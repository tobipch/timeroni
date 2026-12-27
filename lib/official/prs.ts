import * as z from "zod/mini";
import { dayKey, shiftKey } from "@/lib/stats/daily";
import type { RecordKind } from "@/lib/records/records";

/*
 * New official personal records of a WCA profile (user request 2026-12-27): which singles and averages of a
 * competition of the last weeks beat everything the person had before. Values in WCA units (lib/records/records.ts).
 */

/** So long after a competition its PRs are congratulated and stay on the account page. */
const N_NEWS_DAYS = 30;

const dateSchema = z.string().check(z.regex(/^\d{4}-\d{2}-\d{2}$/));

/** The part of GET /persons/<WCA ID>/results that is needed: one row per round. 0 = none, negative = DNF / DNS. */
export const wcaResultsSchema = z.array(z.object({ competition_id: z.string(), event_id: z.string(), best: z.number(), average: z.number() }));
/** GET /persons/<WCA ID>/competitions */
export const wcaCompetitionsSchema = z.array(z.object({ id: z.string(), name: z.string(), start_date: dateSchema, end_date: dateSchema }));

const officialPrSchema = z.object({
  sEvent: z.string().check(z.regex(/^[a-z0-9]{2,8}$/)),
  kind: z.enum(["single", "average"]),
  nValue: z.number().check(z.int(), z.positive()),
  /** The PR before it and the last day of its competition; missing = the first official result. */
  previous: z.optional(z.object({ nValue: z.number().check(z.int(), z.positive()), sDate: dateSchema })),
  sCompetition: z.string().check(z.maxLength(120)),
  sStart: dateSchema,
  sEnd: dateSchema,
});
export type OfficialPr = z.infer<typeof officialPrSchema>;
/** GET /api/records/prs?wca=<WCA ID> */
export const officialPrsSchema = z.object({ aPrs: z.array(officialPrSchema) });

export const isNews = (pr: Pick<OfficialPr, "sEnd">, nNow: number): boolean => pr.sEnd >= shiftKey(dayKey(nNow, 0), -N_NEWS_DAYS);
export const prKey = (pr: OfficialPr): string => `${pr.sEvent}|${pr.kind}|${pr.nValue}`;

/** The current PRs that were set in the last weeks. Equalling the old PR is no new one. */
export function newOfficialPrs(aResults: z.infer<typeof wcaResultsSchema>, aCompetitions: z.infer<typeof wcaCompetitionsSchema>, nNow: number): OfficialPr[] {
  // Oldest first, so the first competition with a value is the one where it became the PR.
  const aByDate = [...aCompetitions].sort((a, b) => (a.start_date < b.start_date ? -1 : a.start_date > b.start_date ? 1 : 0));
  const aOut: OfficialPr[] = [];
  for (const sEvent of new Set(aResults.map((r) => r.event_id))) {
    const aRounds = aResults.filter((r) => r.event_id === sEvent);
    for (const kind of ["single", "average"] as const satisfies readonly RecordKind[]) {
      let pr: OfficialPr | null = null;
      for (const competition of aByDate) {
        const aValues = aRounds.filter((r) => r.competition_id === competition.id).map((r) => (kind === "single" ? r.best : r.average)).filter((n) => n > 0);
        const nValue = Math.min(...aValues);
        if (aValues.length === 0 || (pr && nValue >= pr.nValue)) continue;
        pr = {
          sEvent,
          kind,
          nValue,
          ...(pr ? { previous: { nValue: pr.nValue, sDate: pr.sEnd } } : {}),
          sCompetition: competition.name.slice(0, 120),
          sStart: competition.start_date,
          sEnd: competition.end_date,
        };
      }
      if (pr && isNews(pr, nNow)) aOut.push(pr);
    }
  }
  return aOut;
}
