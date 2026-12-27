import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/records/prs/route";
import type { Solve } from "@/lib/db/schema";
import { prNews } from "@/lib/official/practice";
import { newOfficialPrs, officialPrsSchema, type OfficialPr } from "@/lib/official/prs";

const NOW = new Date("2026-12-27T12:00:00").getTime();
const comp = (id: string, sDate: string) => ({ id, name: `${id} Open`, start_date: sDate, end_date: sDate });
const round = (competition_id: string, event_id: string, best: number, average: number) => ({ competition_id, event_id, best, average });
const A_COMPS = [comp("New", "2026-12-20"), comp("Old", "2026-03-01"), comp("Mid", "2026-06-01")];

describe("newOfficialPrs", () => {
  it("compares the newest competition with everything before it", () => {
    const aRows = [round("New", "333", 850, 1010), round("New", "333", 841, 990), round("Old", "333", 900, 980), round("Mid", "333", 950, 1100)];
    expect(newOfficialPrs(aRows, A_COMPS, NOW)).toEqual([
      { sEvent: "333", kind: "single", nValue: 841, previous: { nValue: 900, sDate: "2026-03-01" }, sCompetition: "New Open", sStart: "2026-12-20", sEnd: "2026-12-20" },
    ]);
  });
  it("skips DNFs, missing averages, ties, old PRs and results without a competition; a first result counts", () => {
    const aRows = [round("Old", "222", 300, 400), round("New", "222", 300, -1), round("New", "333mbf", 890360000, 0), round("New", "333bf", -1, -1), round("Gone", "444", 1, 1), round("Mid", "555", 6000, 7000)];
    const aPrs = newOfficialPrs(aRows, A_COMPS, NOW);
    expect(aPrs.map((p) => [p.sEvent, p.kind])).toEqual([["333mbf", "single"]]);
    expect(aPrs[0]).not.toHaveProperty("previous");
    expect(newOfficialPrs(aRows, A_COMPS, NOW + 60 * 86_400_000)).toEqual([]);
  });
});

let nId = 0;
const solve = (sDay: string, timeMs: number, over: Partial<Solve> = {}): Solve => ({ id: String(nId++), sessionId: "s", timeMs, penalty: "none", scramble: "R", event: "333", createdAt: new Date(`${sDay}T12:00:00`).getTime() + nId, updatedAt: 0, deleted: false, ...over }) as Solve;
const pr = (over: Partial<OfficialPr> = {}): OfficialPr => ({ sEvent: "333", kind: "single", nValue: 1000, sCompetition: "New Open", sStart: "2026-12-20", sEnd: "2026-12-21", ...over });
const A_SESSIONS = [{ id: "s", type: "standard" as const }, { id: "t", type: "timeronly" as const }];
const news = (aPrs: OfficialPr[], aSolves: Solve[]) => prNews(aPrs, aSolves, A_SESSIONS, 0);

describe("prNews", () => {
  it("counts the 30 days before the competition and compares single and average", () => {
    const aSolves = [
      solve("2026-08-01", 5000),
      ...[9500, 10000, 11000, 12000, 13000, 14000].map((n) => solve("2026-12-19", n)),
      solve("2026-11-20", 15000, { penalty: "dnf" }),
      solve("2026-12-10", 1000, { scrambleType: "edges" }),
      solve("2026-12-20", 1000),
      solve("2026-12-19", 1000, { sessionId: "t" }),
    ];
    const [n] = news([pr({ previous: { nValue: 1100, sDate: "2026-07-01" } }), pr({ kind: "average", nValue: 1150 })], aSolves);
    expect(n).toMatchObject({ event: "333", nSolves: 8, sFirstDay: "2026-11-20", sincePrevious: { nSolves: 9, sDate: "2026-07-01" } });
    expect(n?.aDays).toHaveLength(30);
    expect([n?.aDays[0], n?.aDays[20], n?.aDays[29]]).toEqual([1, 1, 6]);
    const [single, average] = n?.aPrs ?? [];
    // 9.50 is better, 10.00 ties, four are slower and the DNF counts as worse.
    expect(single?.home).toMatchObject({ nCount: 7, nBetter: 1, nWorse: 5 });
    expect(single?.home?.nMean).toBeCloseTo(6950 / 6);
    expect(single?.home?.chart?.aBins.reduce((a, b) => a + b, 0)).toBe(6);
    // Three ao5 only.
    expect(average?.home).toBeNull();
  });
  it("needs recent practice: 5 solves, or one attempt of FMC / MultiBLD", () => {
    expect(news([pr()], [1, 2, 3, 4].map((n) => solve("2026-12-19", n * 1000)))).toEqual([]);
    expect(news([pr()], Array.from({ length: 9 }, () => solve("2026-11-01", 9000)))).toEqual([]);
    const [fm] = news([pr({ sEvent: "333fm", nValue: 25 })], [solve("2026-12-19", 30000, { event: "333fm" })]);
    expect(fm).toMatchObject({ nSolves: 1, nSolvingMs: 0 });
    expect(news([pr({ sEvent: "magic" })], [])).toEqual([]);
  });
  it("MultiBLD is ranked but not drawn; the most practised event comes first", () => {
    const aSolves = [
      ...[2, 3, 4, 5, 6].map((n) => solve("2026-12-18", 600_000, { event: "333mbf", multi: { solved: n, attempted: 6 } } as Partial<Solve>)),
      ...Array.from({ length: 9 }, () => solve("2026-12-18", 4000, { event: "222" })),
    ];
    const a = news([pr({ sEvent: "333mbf", nValue: 950060001 }), pr({ sEvent: "222", nValue: 400 }), pr({ sEvent: "222", nValue: 400, kind: "average" })], aSolves);
    expect(a.map((n) => n.event)).toEqual(["222", "333mbf"]);
    expect(a[1]?.aPrs[0]?.home).toMatchObject({ nCount: 5, nMean: null, chart: null });
    // All equal: nothing to draw.
    expect(a[0]?.aPrs.map((p) => p.home?.chart)).toEqual([null, null]);
  });
  it("big cubes compare with means of 3, all DNF leaves no mean", () => {
    const aSolves = Array.from({ length: 8 }, (_, i) => solve("2026-12-18", 150_000 + i * 1000, { event: "666" }));
    expect(news([pr({ sEvent: "666", kind: "average", nValue: 15_100 })], aSolves)[0]?.aPrs[0]?.home).toMatchObject({ nCount: 6, nBetter: 0, nWorse: 5 });
    const aDnf = Array.from({ length: 6 }, () => solve("2026-12-18", 60_000, { event: "333bf", penalty: "dnf" }));
    expect(news([pr({ sEvent: "333bf" })], aDnf)[0]?.aPrs[0]?.home).toEqual({ nCount: 6, nBetter: 0, nWorse: 6, nMean: null, chart: null });
  });
});

describe("GET /api/records/prs", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  const ask = (sQuery: string) => GET(new Request(`http://localhost/api/records/prs?${sQuery}`));
  it("answers with the new PRs, 400 without a WCA ID and 502 when the WCA fails", async () => {
    const sToday = new Date().toISOString().slice(0, 10);
    const M: Record<string, unknown> = {
      "/persons/2020TEST01/results": [{ id: 1, round_id: 2, attempts: [900], ...round("New", "333", 900, 0) }],
      "/persons/2020TEST01/competitions": [comp("New", sToday)],
    };
    vi.stubGlobal("fetch", (sUrl: string) => {
      const answer = M[sUrl.replace(/^.*\/api\/v0/, "")];
      return Promise.resolve(answer ? Response.json(answer) : new Response("", { status: 404 }));
    });
    const response = await ask("wca=2020TEST01");
    expect(response.status).toBe(200);
    expect(officialPrsSchema.parse(await response.json()).aPrs).toMatchObject([{ sEvent: "333", kind: "single", nValue: 900 }]);
    expect((await ask("wca=x")).status).toBe(400);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect((await ask("wca=2020NONE01")).status).toBe(502);
  });
});
