import * as z from "zod/mini";
import { DNF, effectiveMs, meanOfValues, averageOfValues, type TimedResult } from "@/lib/stats/average";
import { isMultiDnf, multiPoints } from "@/lib/stats/multi";
import { countryByIso2, M_WCA_CONTINENTS } from "./countries";

/*
 * Record crowns (user request, approved prototype "Record Crowns"): a solve or WCA average at or under the
 * national (NR), continental (CR) or world record (WR) of the user's country. Values compared in the WCA's
 * units: centiseconds (results over 10 minutes rounded to whole seconds, 9f2), FMC single = moves, FMC
 * mean = moves x 100, MultiBLD = 0DDTTTTTMM (99 - points, seconds, missed cubes). Smaller is better, a tie
 * counts (equalling a record is a record).
 */

export type RecordTier = "nr" | "cr" | "wr";
export type RecordKind = "single" | "average";

const pairSchema = z.object({ single: z.optional(z.nullable(z.number().check(z.int(), z.positive()))), average: z.optional(z.nullable(z.number().check(z.int(), z.positive()))) });
const byEventSchema = z.record(z.string(), pairSchema);
/** GET https://www.worldcubeassociation.org/api/v0/records */
export const wcaRecordsSchema = z.object({
  world_records: byEventSchema,
  continental_records: z.record(z.string(), byEventSchema),
  national_records: z.record(z.string(), byEventSchema),
});
export type WcaRecords = z.infer<typeof wcaRecordsSchema>;

const valuesSchema = z.object({ single: z.optional(z.number().check(z.int(), z.positive())), average: z.optional(z.number().check(z.int(), z.positive())) });
type RecordValues = z.infer<typeof valuesSchema>;

/** What a device needs: the three record levels of each event for one country. */
export const regionRecordsSchema = z.object({
  sCountryIso2: z.string().check(z.regex(/^[A-Z]{2}$/)),
  sCountryName: z.string().check(z.maxLength(80)),
  sContinentName: z.string().check(z.maxLength(40)),
  sContinentRecordName: z.string().check(z.maxLength(8)),
  events: z.record(z.string().check(z.regex(/^[a-z0-9]{2,8}$/)), z.object({ nr: valuesSchema, cr: valuesSchema, wr: valuesSchema })),
});
export type RegionRecords = z.infer<typeof regionRecordsSchema>;

const clean = (pair: z.infer<typeof pairSchema> | undefined): RecordValues => ({
  ...(pair?.single ? { single: pair.single } : {}),
  ...(pair?.average ? { average: pair.average } : {}),
});

/** The records of one country (null when the WCA does not know it). */
export function buildRegionRecords(raw: WcaRecords, sIso2: string): RegionRecords | null {
  const country = countryByIso2(sIso2);
  const continent = country ? M_WCA_CONTINENTS[country.sContinent] : undefined;
  if (!country || !continent) return null;
  const national = raw.national_records[country.sId] ?? {};
  const continental = raw.continental_records[country.sContinent] ?? {};
  const events: RegionRecords["events"] = {};
  for (const [sEvent, world] of Object.entries(raw.world_records)) {
    if (!/^[a-z0-9]{2,8}$/.test(sEvent)) continue;
    events[sEvent] = { nr: clean(national[sEvent]), cr: clean(continental[sEvent]), wr: clean(world) };
  }
  return { sCountryIso2: country.sIso2, sCountryName: country.sName, sContinentName: continent.sName, sContinentRecordName: continent.sRecordName, events };
}

/** The WCA average of an event: mean of 3 for 6x6, 7x7, 4BLD, 5BLD and FMC, else
 * average of 5 (3BLD included, as the WCA counts it now); none for MultiBLD. */
export function averageSize(sEvent: string): { nSize: number; bMean: boolean } | null {
  if (sEvent === "333mbf") return null;
  return ["666", "777", "444bf", "555bf", "333fm"].includes(sEvent) ? { nSize: 3, bMean: true } : { nSize: 5, bMean: false };
}

/** Centiseconds as the WCA writes them: under 10 minutes truncated (singles) / rounded (averages), above rounded to seconds. */
function centis(nMs: number, bAverage: boolean): number {
  const nCs = bAverage ? Math.round(nMs / 10) : Math.floor(nMs / 10);
  return nCs >= 60_000 ? Math.round(nCs / 100) * 100 : nCs;
}

export interface RecordSolve extends TimedResult {
  event: string;
  multi?: { solved: number; attempted: number };
  scrambleType?: string;
}

/**
 * Scramble types whose states are drawn as in competition (user request: no record for a solve of a
 * practice type such as 3BLD edges only). No type = WCA random state; "o222" is a 2x2 random state too,
 * only written as its shortest solution.
 */
const A_OFFICIAL_TYPES: readonly string[] = ["o222"];

export function isOfficialScramble(solve: { scrambleType?: string }): boolean {
  return solve.scrambleType === undefined || A_OFFICIAL_TYPES.includes(solve.scrambleType);
}

/** A single in WCA units, or null (DNF, no time, a practice scramble type). */
export function singleValue(solve: RecordSolve): number | null {
  if (!isOfficialScramble(solve)) return null;
  if (solve.multi) {
    if (isMultiDnf(solve.multi)) return null;
    const nMissed = solve.multi.attempted - solve.multi.solved;
    return (99 - multiPoints(solve.multi)) * 10_000_000 + Math.floor(solve.timeMs / 1000) * 100 + nMissed;
  }
  const nMs = effectiveMs(solve);
  if (nMs === DNF || nMs <= 0) return null;
  if (solve.event === "333fm") return Math.round(nMs / 1000);
  return centis(nMs, false);
}

/**
 * The WCA average of the newest results (newest first, one event), in WCA units; null if none, DNF or one
 * of its solves had a practice scramble type.
 */
export function averageValue(aNewestFirst: readonly (TimedResult & { scrambleType?: string })[], sEvent: string): { nMs: number; nValue: number } | null {
  const size = averageSize(sEvent);
  if (!size || aNewestFirst.length < size.nSize) return null;
  const aWindow = aNewestFirst.slice(0, size.nSize);
  if (!aWindow.every(isOfficialScramble)) return null;
  const aValues = aWindow.map(effectiveMs);
  const nMs = size.bMean ? meanOfValues(aValues) : averageOfValues(aValues);
  if (nMs === null || nMs === DNF) return null;
  return { nMs, nValue: centis(nMs, true) };
}

/** The highest record tier a value reaches (at or under the record), or null. */
export function recordTier(nValue: number | null, kind: RecordKind, records: RegionRecords | null, sEvent: string): RecordTier | null {
  const levels = records?.events[sEvent];
  if (nValue === null || !levels) return null;
  for (const tier of ["wr", "cr", "nr"] as const) {
    const nRecord = levels[tier][kind];
    if (nRecord !== undefined && nValue <= nRecord) return tier;
  }
  return null;
}

/** A record value as text: times with 2 decimals, FMC moves, MultiBLD "solved/attempted mm:ss". */
export function formatRecord(nValue: number, kind: RecordKind, sEvent: string): string {
  if (sEvent === "333mbf") {
    const nPoints = 99 - Math.floor(nValue / 10_000_000);
    const nSeconds = Math.floor(nValue / 100) % 100_000;
    const nMissed = nValue % 100;
    const nSolved = nPoints + nMissed;
    return `${nSolved}/${nSolved + nMissed} ${Math.floor(nSeconds / 60)}:${String(nSeconds % 60).padStart(2, "0")}`;
  }
  if (sEvent === "333fm") return kind === "single" ? String(nValue) : (nValue / 100).toFixed(2);
  const nWhole = Math.floor(nValue / 100);
  const sFraction = String(nValue % 100).padStart(2, "0");
  return nWhole >= 60 ? `${Math.floor(nWhole / 60)}:${String(nWhole % 60).padStart(2, "0")}.${sFraction}` : `${nWhole}.${sFraction}`;
}

/** "Switzerland NR", "Europe ER", "WR": the record a tier names. */
export function recordName(tier: RecordTier, records: RegionRecords): string {
  if (tier === "wr") return "WR";
  return tier === "cr" ? `${records.sContinentName} ${records.sContinentRecordName}` : `${records.sCountryName} NR`;
}

export interface RecordHit {
  kind: RecordKind;
  tier: RecordTier;
  /** The user's value as WCA units (for the record line) and the record it beat or tied. */
  nValue: number;
  nRecord: number;
}

/** The record hits of a new single and the average it completes. */
export function recordHits(single: number | null, average: number | null, records: RegionRecords | null, sEvent: string): RecordHit[] {
  const aHits: RecordHit[] = [];
  for (const [kind, nValue] of [
    ["single", single],
    ["average", average],
  ] as const) {
    const tier = recordTier(nValue, kind, records, sEvent);
    const nRecord = tier && records ? records.events[sEvent]?.[tier][kind] : undefined;
    if (tier && nValue !== null && nRecord !== undefined) aHits.push({ kind, tier, nValue, nRecord });
  }
  return aHits;
}

export const M_TIER_COLOUR: Record<RecordTier, string> = { nr: "#30d158", cr: "#ff9f0a", wr: "#ff453a" };
