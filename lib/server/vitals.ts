import { gte, lt, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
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
const p75 = (column: AnyPgColumn) => sql<number | null>`percentile_cont(0.75) within group (order by ${column})`;
const P75_COLUMNS = {
  nVisits: sql<number>`count(*)`,
  lcp: p75(v.lcp),
  fcp: p75(v.fcp),
  ttfb: p75(v.ttfb),
  inp: p75(v.inp),
  cls: p75(v.cls),
  scramble: p75(v.scramble),
};

type P75Row = { [K in keyof VitalsP75]: unknown };
const num = (value: unknown): number | null => (value === null || value === undefined ? null : Number(value));
function toP75(row: P75Row | undefined): VitalsP75 {
  return {
    nVisits: Number(row?.nVisits ?? 0),
    lcp: num(row?.lcp),
    fcp: num(row?.fcp),
    ttfb: num(row?.ttfb),
    inp: num(row?.inp),
    cls: num(row?.cls),
    scramble: num(row?.scramble),
  };
}

/** p75 of every value over 7 and 28 days, and over 28 days per device, start page and session size. */
export async function vitalsStats(db: Db, nNow: number): Promise<VitalsStats> {
  const since7 = gte(v.at, nNow - 7 * N_DAY_MS);
  const since28 = gte(v.at, nNow - 28 * N_DAY_MS);
  const [last7] = await db.select(P75_COLUMNS).from(v).where(since7);
  const [last28] = await db.select(P75_COLUMNS).from(v).where(since28);
  const aDevices = await db.select({ ...P75_COLUMNS, sDevice: v.device }).from(v).where(since28).groupBy(v.device).orderBy(v.device);
  const aRoutes = await db.select({ ...P75_COLUMNS, sRoute: v.route }).from(v).where(since28).groupBy(v.route).orderBy(sql`count(*) desc`, v.route);
  const aSolves = await db.select({ ...P75_COLUMNS, sSolves: v.solves }).from(v).where(since28).groupBy(v.solves);
  const nOrder = (s: string) => A_SOLVE_BUCKETS.indexOf(s as (typeof A_SOLVE_BUCKETS)[number]);
  return {
    last7: toP75(last7),
    last28: toP75(last28),
    aDevices: aDevices.map((row) => ({ ...toP75(row), sDevice: row.sDevice })),
    aRoutes: aRoutes.map((row) => ({ ...toP75(row), sRoute: row.sRoute })),
    aSolves: aSolves.map((row) => ({ ...toP75(row), sSolves: row.sSolves })).sort((a, b) => nOrder(a.sSolves) - nOrder(b.sSolves)),
  };
}
