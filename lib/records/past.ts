import * as z from "zod/mini";
import type { RecordKind, RegionRecords } from "./records";

/*
 * Records that were replaced while this device knew them (medals, user request 2026-12-27): a solve that was at
 * a national record stays one when somebody breaks the record later, and a solve under the own official PR
 * stays under it after the next competition. Kept on this device only (localStorage).
 */

const S_KEY = "timeroni.recordPast.v1";
const N_MAX = 500;
const A_LEVELS = ["nr", "cr", "wr", "pr"] as const;
export type RecordLevel = (typeof A_LEVELS)[number];

const pastSchema = z.object({
  /** ISO country; PRs belong to the query they came with (the WCA profile). */
  sOwner: z.string().check(z.maxLength(40)),
  sEvent: z.string().check(z.maxLength(8)),
  level: z.enum(A_LEVELS),
  kind: z.enum(["single", "average"]),
  nValue: z.number().check(z.int(), z.positive()),
  /** The value was still the record at this moment. */
  nUntil: z.number(),
});
export type PastRecord = z.infer<typeof pastSchema>;

/** What changed between two answers of the same query. */
export function replacedRecords(old: RegionRecords, next: RegionRecords, sQuery: string, nNow: number): PastRecord[] {
  const aOut: PastRecord[] = [];
  for (const [sEvent, levels] of Object.entries(old.events)) {
    for (const level of A_LEVELS) {
      const before = level === "pr" ? old.personal?.[sEvent] : levels[level];
      const after = level === "pr" ? next.personal?.[sEvent] : next.events[sEvent]?.[level];
      for (const kind of ["single", "average"] as const satisfies readonly RecordKind[]) {
        const nValue = before?.[kind];
        if (nValue !== undefined && after?.[kind] !== undefined && after[kind] < nValue) aOut.push({ sOwner: level === "pr" ? sQuery : old.sCountryIso2, sEvent, level, kind, nValue, nUntil: nNow });
      }
    }
  }
  return aOut;
}

export function readPastRecords(): PastRecord[] {
  try {
    const parsed = z.array(pastSchema).safeParse(JSON.parse(localStorage.getItem(S_KEY) ?? "[]"));
    return parsed.success ? parsed.data : [];
  } catch (error) {
    // Blocked storage or broken JSON: medals compare with the records of today only.
    console.warn("Past records not readable", error);
    return [];
  }
}

export function rememberPastRecords(aNew: readonly PastRecord[]): void {
  if (aNew.length === 0) return;
  try {
    localStorage.setItem(S_KEY, JSON.stringify([...readPastRecords(), ...aNew].slice(-N_MAX)));
  } catch (error) {
    console.warn("Past records not saved", error);
  }
}
