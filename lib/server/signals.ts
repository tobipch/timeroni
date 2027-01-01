import { gte, lt, sql } from "drizzle-orm";
import * as schema from "@/lib/server/db/schema";
import type { Db } from "@/lib/server/sync";
import { A_COUNTERS, type SignalsReport, type SignalsStats } from "@/lib/signals/protocol";

const N_DAY_MS = 86_400_000;
/** As the speed numbers: kept for 90 days. */
export const N_SIGNALS_KEEP_DAYS = 90;
const N_ERRORS_SHOWN = 30;

const s = schema.signals;

/** Adds a report to the counts of the day (one row per day, signal, version and browser: no visits stored). */
export async function recordSignals(db: Db, report: SignalsReport, nNow: number): Promise<void> {
  const nDay = Math.floor(nNow / N_DAY_MS);
  const common = { day: nDay, version: report.version, browser: `${report.browser}, ${report.system}` };
  const aRows = [
    ...report.counts.map((c) => ({ ...common, signal: c.counter as string, code: 0, count: c.n, place: "" })),
    ...report.errors.map((e) => ({ ...common, signal: `error:${e.area}`, code: e.code, count: e.n, place: e.place ?? "" })),
  ];
  if (aRows.length === 0) return;
  await db.insert(s).values(aRows).onDuplicateKeyUpdate({ set: { count: sql.raw("`count` + values(`count`)"), place: sql.raw("if(values(`place`) = '', `place`, values(`place`))") } });
  if (nNow % 20 === 0) await db.delete(s).where(lt(s.day, nDay - N_SIGNALS_KEEP_DAYS));
}

/** The last 7 days (today included) next to the 7 days before. */
export async function signalsStats(db: Db, nNow: number): Promise<SignalsStats> {
  const nDay = Math.floor(nNow / N_DAY_MS);
  const aRows = await db.select().from(s).where(gte(s.day, nDay - N_SIGNALS_KEEP_DAYS));
  const mCounts = new Map(A_COUNTERS.map((sCounter) => [sCounter as string, { sCounter, n7: 0, nBefore: 0 }]));
  const mErrors = new Map<string, SignalsStats["aErrors"][number] & { nFirstDay: number; nPlaceDay: number }>();
  for (const row of aRows) {
    const bLast7 = row.day > nDay - 7;
    const bBefore = !bLast7 && row.day > nDay - 14;
    let entry: { n7: number; nBefore: number } | undefined = mCounts.get(row.signal);
    if (row.signal.startsWith("error:")) {
      const sKey = `${row.signal}:${row.code}`;
      const error = mErrors.get(sKey) ?? { sArea: row.signal.slice("error:".length), nCode: row.code, n7: 0, nBefore: 0, sFirstVersion: row.version, aWhere: [], nFirstDay: row.day, nPlaceDay: 0 };
      if (row.day < error.nFirstDay) Object.assign(error, { nFirstDay: row.day, sFirstVersion: row.version });
      if ((bLast7 || bBefore) && !error.aWhere.includes(row.browser)) error.aWhere.push(row.browser);
      if (row.place && row.day >= error.nPlaceDay) Object.assign(error, { nPlaceDay: row.day, sPlace: row.place });
      mErrors.set(sKey, error);
      entry = error;
    }
    if (!entry) continue;
    if (bLast7) entry.n7 += row.count;
    else if (bBefore) entry.nBefore += row.count;
  }
  const aErrors = [...mErrors.values()].filter((e) => e.n7 + e.nBefore > 0).sort((a, b) => b.n7 - a.n7 || b.nBefore - a.nBefore);
  return {
    aCounts: [...mCounts.values()],
    aErrors: aErrors.slice(0, N_ERRORS_SHOWN).map(({ sArea, nCode, n7, nBefore, sFirstVersion, aWhere, sPlace }) => ({ sArea, nCode, n7, nBefore, sFirstVersion, aWhere: aWhere.sort(), ...(sPlace ? { sPlace } : {}) })),
  };
}
