import { gte, lt } from "drizzle-orm";
import * as schema from "@/lib/server/db/schema";
import type { Db } from "@/lib/server/sync";
import { A_SOLVE_BUCKETS, type VitalsP75, type VitalsReport, type VitalsStats } from "@/lib/vitals/protocol";

const N_DAY_MS = 86_400_000;
/** Reports are kept this long (the admin page shows at most 28 days). */
export const N_VITALS_KEEP_MS = 90 * N_DAY_MS;

export async function recordVitals(db: Db, report: VitalsReport, nNow: number): Promise<void> {
  await db.insert(schema.vitals).values({ ...report, at: nNow });
  // Old rows go now and then (indexed on "at"; cheap even when nothing is due).
  if (nNow % 20 === 0) await db.delete(schema.vitals).where(lt(schema.vitals.at, nNow - N_VITALS_KEEP_MS));
}

const v = schema.vitals;
const A_METRICS = ["lcp", "fcp", "ttfb", "inp", "cls", "scramble"] as const;
type VitalsRow = Pick<typeof schema.vitals.$inferSelect, "at" | "route" | "device" | "solves" | (typeof A_METRICS)[number]>;

/** The 75th percentile with linear interpolation (what Postgres' percentile_cont(0.75) gave); null without values. */
function p75(aValues: readonly (number | null)[]): number | null {
  const aSorted = aValues.filter((n): n is number => n !== null).sort((a, b) => a - b);
  if (aSorted.length === 0) return null;
  const nPos = 0.75 * (aSorted.length - 1);
  const nLow = Math.floor(nPos);
  const nLowValue = aSorted[nLow] as number;
  const nHighValue = aSorted[Math.ceil(nPos)] as number;
  return nLowValue + (nHighValue - nLowValue) * (nPos - nLow);
}

function toP75(aRows: readonly VitalsRow[]): VitalsP75 {
  const result: VitalsP75 = { nVisits: aRows.length, lcp: null, fcp: null, ttfb: null, inp: null, cls: null, scramble: null };
  for (const sMetric of A_METRICS) result[sMetric] = p75(aRows.map((row) => row[sMetric]));
  return result;
}

function groupBy(aRows: readonly VitalsRow[], key: (row: VitalsRow) => string): Map<string, VitalsRow[]> {
  const mGroups = new Map<string, VitalsRow[]>();
  for (const row of aRows) {
    const sKey = key(row);
    const aGroup = mGroups.get(sKey);
    if (aGroup) aGroup.push(row);
    else mGroups.set(sKey, [row]);
  }
  return mGroups;
}

/**
 * p75 of every value over 7 and 28 days, and over 28 days per device, start page and session size. Computed
 * here from the rows of the last 28 days (MariaDB has percentile_cont only as a window function; a few
 * thousand small rows).
 */
export async function vitalsStats(db: Db, nNow: number): Promise<VitalsStats> {
  const aRows: VitalsRow[] = await db
    .select({ at: v.at, route: v.route, device: v.device, solves: v.solves, lcp: v.lcp, fcp: v.fcp, ttfb: v.ttfb, inp: v.inp, cls: v.cls, scramble: v.scramble })
    .from(v)
    .where(gte(v.at, nNow - 28 * N_DAY_MS));
  const aLast7 = aRows.filter((row) => row.at >= nNow - 7 * N_DAY_MS);
  const nOrder = (s: string) => A_SOLVE_BUCKETS.indexOf(s as (typeof A_SOLVE_BUCKETS)[number]);
  const aRoutes = [...groupBy(aRows, (row) => row.route)].map(([sRoute, aGroup]) => ({ ...toP75(aGroup), sRoute }));
  aRoutes.sort((a, b) => b.nVisits - a.nVisits || (a.sRoute < b.sRoute ? -1 : a.sRoute > b.sRoute ? 1 : 0));
  return {
    last7: toP75(aLast7),
    last28: toP75(aRows),
    aDevices: [...groupBy(aRows, (row) => row.device)].map(([sDevice, aGroup]) => ({ ...toP75(aGroup), sDevice })).sort((a, b) => (a.sDevice < b.sDevice ? -1 : 1)),
    aRoutes,
    aSolves: [...groupBy(aRows, (row) => row.solves)].map(([sSolves, aGroup]) => ({ ...toP75(aGroup), sSolves })).sort((a, b) => nOrder(a.sSolves) - nOrder(b.sSolves)),
  };
}
