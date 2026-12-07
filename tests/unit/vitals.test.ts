import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/lib/server/db/schema";
import type { Db } from "@/lib/server/sync";
import { N_VITALS_KEEP_MS, recordVitals, vitalsStats } from "@/lib/server/vitals";
import { clsOf, inpOf, routeOf, startVitals, S_SCRAMBLE_MARK } from "@/lib/vitals/collect";
import { solveBucket, vitalsReportSchema, vitalsStatsSchema, type VitalsReport } from "@/lib/vitals/protocol";

const N_DAY = 86_400_000;

async function serverDb(): Promise<Db> {
  const db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder: "drizzle" });
  return db as unknown as Db;
}

const report = (patch: Partial<VitalsReport> = {}): VitalsReport => ({
  route: "/",
  device: "mobile",
  solves: "1-999",
  lcp: 1000,
  fcp: 800,
  ttfb: 100,
  inp: 120,
  cls: 0.01,
  scramble: 700,
  ...patch,
});

describe("vitals measuring", () => {
  it("CLS is the largest session window and ignores shifts after input", () => {
    expect(clsOf([])).toBe(0);
    const aShifts = [
      { value: 0.1, startTime: 100, hadRecentInput: false },
      { value: 0.05, startTime: 900, hadRecentInput: false },
      { value: 0.5, startTime: 1000, hadRecentInput: true },
      // More than 1 s gap: a new window.
      { value: 0.02, startTime: 3000, hadRecentInput: false },
      // Windows end after 5 s even without gaps.
      ...Array.from({ length: 12 }, (_, i) => ({ value: 0.03, startTime: 10_000 + i * 500, hadRecentInput: false })),
    ];
    // The long run splits at 5 s: 11 shifts (0.33) in the first window.
    expect(clsOf(aShifts)).toBeCloseTo(0.33, 5);
  });

  it("INP is the longest interaction, one in 50 ignored", () => {
    expect(inpOf(new Map())).toBeNull();
    expect(inpOf(new Map([[1, 80], [2, 300], [3, 120]]))).toBe(300);
    const m = new Map(Array.from({ length: 100 }, (_, i) => [i + 1, i < 2 ? 1000 : 50] as [number, number]));
    expect(inpOf(m)).toBe(50);
  });

  it("maps paths to the known pages and counts solves in steps", () => {
    expect(routeOf("/")).toBe("/");
    expect(routeOf("/stats/")).toBe("/stats");
    expect(routeOf("/secret")).toBe("other");
    expect([null, 0, 1, 999, 1000, 9999, 10_000, 49_999, 50_000].map(solveBucket)).toEqual(["unknown", "0", "1-999", "1-999", "1k-9k", "1k-9k", "10k-49k", "10k-49k", "50k+"]);
  });

  it("accepts only plain numbers in range", () => {
    expect(vitalsReportSchema.safeParse(report()).success).toBe(true);
    expect(vitalsReportSchema.safeParse(report({ lcp: -1 })).success).toBe(false);
    expect(vitalsReportSchema.safeParse(report({ inp: 1.5 })).success).toBe(false);
    expect(vitalsReportSchema.safeParse({ ...report(), route: "/x" }).success).toBe(false);
    expect(vitalsReportSchema.safeParse(report({ lcp: null, cls: null, scramble: null })).success).toBe(true);
  });
});

describe("vitals in the browser", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("sends one report when the page is hidden (beacon, else keepalive fetch)", () => {
    const listeners = new Map<string, ((event: Event) => void)[]>();
    const aObserved: string[] = [];
    let nNow = 0;
    const marks = new Map<string, { startTime: number }[]>();
    class FakeObserver {
      static supportedEntryTypes = ["largest-contentful-paint", "layout-shift", "event"];
      constructor(private readonly callback: (list: { getEntries: () => PerformanceEntry[] }) => void) {}
      observe({ type }: { type: string }) {
        aObserved.push(type);
        const entries: Record<string, unknown[]> = {
          "largest-contentful-paint": [{ startTime: 640 }],
          "layout-shift": [{ value: 0.04, startTime: 300, hadRecentInput: false }],
          event: [{ interactionId: 7, duration: 96 }, { interactionId: 0, duration: 400 }],
        };
        this.callback({ getEntries: () => (entries[type] ?? []) as PerformanceEntry[] });
      }
    }
    const sent: string[] = [];
    const fetchCalls: unknown[] = [];
    vi.stubGlobal("PerformanceObserver", FakeObserver);
    vi.stubGlobal("addEventListener", (sType: string, fn: (event: Event) => void) => listeners.set(sType, [...(listeners.get(sType) ?? []), fn]));
    vi.stubGlobal("location", { pathname: "/" });
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    vi.stubGlobal("document", { visibilityState: "visible" });
    vi.stubGlobal("performance", {
      now: () => nNow++,
      getEntriesByType: () => [{ responseStart: 88.4 }],
      getEntriesByName: (sName: string) => (sName === "first-contentful-paint" ? [{ startTime: 512.6 }] : (marks.get(sName) ?? [])),
    });
    marks.set(S_SCRAMBLE_MARK, [{ startTime: 701 }]);
    const bBeaconOk = false;
    vi.stubGlobal("navigator", { sendBeacon: (_sUrl: string, sBody: string) => (sent.push(sBody), bBeaconOk) });
    vi.stubGlobal("fetch", (...args: unknown[]) => (fetchCalls.push(args), Promise.resolve(new Response(null))));

    startVitals(() => 1234);
    startVitals(() => 1); // second call: ignored
    expect(aObserved).toEqual(["largest-contentful-paint", "layout-shift", "event"]);
    const fire = (sType: string) => (listeners.get(sType) ?? []).forEach((fn) => fn(new Event(sType)));
    fire("visibilitychange"); // still visible: nothing
    expect(sent).toHaveLength(0);
    fire("pagehide");
    fire("pagehide");
    expect(sent).toHaveLength(1);
    expect(JSON.parse(sent[0] as string)).toEqual({ route: "/", device: "mobile", solves: "1k-9k", lcp: 640, fcp: 513, ttfb: 88, inp: 96, cls: 0.04, scramble: 701 });
    // The beacon was refused: the same report went by fetch.
    expect(fetchCalls).toHaveLength(1);
  });
});

describe("vitals on the server", () => {
  it("stores reports and gives p75 values per period, device, page and session size", async () => {
    const db = await serverDb();
    const nNow = 100 * N_DAY + 1;
    for (let i = 1; i <= 4; i++) await recordVitals(db, report({ lcp: i * 1000, scramble: i * 100 }), nNow - N_DAY);
    await recordVitals(db, report({ device: "desktop", route: "/stats", solves: "50k+", lcp: 500, scramble: null }), nNow - 10 * N_DAY);
    await recordVitals(db, report({ lcp: 99_000 }), nNow - 40 * N_DAY);
    const stats = vitalsStatsSchema.parse(await vitalsStats(db, nNow));
    expect(stats.last7.nVisits).toBe(4);
    expect(stats.last7.lcp).toBe(3250);
    expect(stats.last7.scramble).toBe(325);
    expect(stats.last28.nVisits).toBe(5);
    expect(stats.aDevices.map((d) => [d.sDevice, d.nVisits])).toEqual([["desktop", 1], ["mobile", 4]]);
    expect(stats.aRoutes.map((r) => r.sRoute)).toEqual(["/", "/stats"]);
    expect(stats.aSolves.map((s) => s.sSolves)).toEqual(["1-999", "50k+"]);
    expect(stats.aSolves[1]?.scramble).toBeNull();
  });

  it("deletes reports older than the keep time now and then", async () => {
    const db = await serverDb();
    await recordVitals(db, report(), 1);
    const nNow = N_VITALS_KEEP_MS + 1000; // divisible by 20: clean-up runs
    await recordVitals(db, report(), nNow);
    const aRows = await db.select().from(schema.vitals);
    expect(aRows.map((r) => r.at)).toEqual([nNow]);
    const empty = await vitalsStats(db, nNow + 60 * N_DAY);
    expect(empty.last28).toEqual({ nVisits: 0, lcp: null, fcp: null, ttfb: null, inp: null, cls: null, scramble: null });
  });
});
