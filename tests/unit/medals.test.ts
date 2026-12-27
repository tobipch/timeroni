import { describe, expect, it } from "vitest";
import type { Session, Solve } from "@/lib/db/schema";
import { medalGroups, progressText, upgradedMedals, type Medal, type MedalId, type MedalInput } from "@/lib/medals/medals";
import type { RegionRecords } from "@/lib/records/records";
import type { EventId } from "@/lib/scramble/events";
import { summarizeDays } from "@/lib/stats/daily";

const N_DAY = 86_400_000;
const N_START = new Date(2026, 11, 1, 12).getTime();
let nId = 0;
const solve = (event: EventId, timeMs: number, more: Partial<Solve> = {}): Solve => {
  const nAt = N_START + nId++ * 60_000;
  return { id: `s${nId}`, sessionId: "a", timeMs, penalty: "none", scramble: "R U", event, createdAt: nAt, updatedAt: nAt, deleted: false, ...more };
};
const many = (event: EventId, aMs: readonly number[], more?: Partial<Solve>) => aMs.map((n) => solve(event, n, more));
const level = (single: number, average?: number) => ({ single, ...(average ? { average } : {}) });
const records: RegionRecords = {
  sCountryIso2: "CH",
  sCountryName: "Switzerland",
  sContinentName: "Europe",
  sContinentRecordName: "ER",
  events: {
    "333": { nr: level(900, 1000), cr: level(500, 600), wr: level(400, 500) },
    "222": { nr: level(200, 300), cr: level(150, 200), wr: level(50, 100) },
    pyram: { nr: level(300, 400), cr: level(200, 300), wr: level(100, 200) },
    "333fm": { nr: level(22, 2500), cr: level(20, 2200), wr: level(16, 2000) },
    // 60 points in the encoding of the WCA.
    "333mbf": { nr: level(690_300_000), cr: level(590_300_000), wr: level(390_300_000) },
  },
  personal: { "333": level(1000, 1200), "222": level(250) },
};

const aSessions: Pick<Session, "id" | "type">[] = [{ id: "a", type: "standard" }, { id: "b", type: "standard" }, { id: "t", type: "timeronly" }];
const input = (aSolves: Solve[], more: Partial<MedalInput> = {}): MedalInput => ({ aSolves, aSessions, mDays: summarizeDays(aSolves, 0), records, aPast: [], bSignedIn: true, nAlgs: 0, aWeeks: [], ...more });
const medals = (aSolves: Solve[], more?: Partial<MedalInput>) => new Map(medalGroups(input(aSolves, more)).flatMap((g) => g.aMedals).map((m) => [m.id, m]));
const one = (id: MedalId, aSolves: Solve[], more?: Partial<MedalInput>) => medals(aSolves, more).get(id) as Medal;

describe("medals", () => {
  it("are 14 with seven steps each, all open without solves", () => {
    const all = medals([]);
    expect(all.size).toBe(14);
    for (const m of all.values()) {
      expect(m.aSteps).toHaveLength(7);
      expect(m.nTier).toBe(-1);
      expect(m.nNext).toBe(m.aSteps.findIndex((s) => s !== null));
    }
  });

  it("Record breaker counts events and starts at silver; a higher record counts for the lower ones", () => {
    const aSlow = many("333", [1200, 1300, 1250, 1220, 1280, 1290].map((n) => n * 10));
    const none = one("rec", aSlow);
    expect(none.aSteps[0]).toBeNull();
    expect(none.nTier).toBe(-1);
    expect(progressText(none, none.aSteps[1]!)).toBe("Closest: 3x3, 12.00 vs 9.00");
    // 8.90 s is a national record, 4.90 s a continental one.
    expect(one("rec", [...aSlow, solve("333", 8909)]).nTier).toBe(1);
    const cr = one("rec", [...aSlow, solve("333", 4900)]);
    expect(cr.nTier).toBe(3);
    expect(cr.table?.aRows.find((r) => r.event === "333")?.aCells.map((c) => c.bDone)).toEqual([true, true, false]);
  });

  it("does not take a slip of the finger, a practice scramble or a Timer Only solve for a record", () => {
    const aSlow = many("333", Array.from({ length: 20 }, (_, i) => 12_000 + i * 50));
    expect(one("rec", [...aSlow, solve("333", 1500)]).nTier).toBe(-1);
    expect(one("rec", [...aSlow, solve("333", 3000)]).nTier).toBe(-1);
    // The first solves of a fast event have nothing to compare with yet.
    expect(one("rec", [solve("222", 1400)]).nTier).toBe(-1);
    expect(one("rec", [...aSlow, solve("333", 8900, { scrambleType: "333/ll" as never })]).nTier).toBe(-1);
    expect(one("rec", [...aSlow, solve("333", 8900, { sessionId: "t" })]).nTier).toBe(-1);
  });

  it("believes lucky singles in short events when the usual time is under 5 s", () => {
    const aUsual = [2500, 2600, 2400, 2700, 2550, 2650];
    const cells = (event: EventId, aMs: number[], nMs: number) => one("rec", [...many(event, aMs), solve(event, nMs)]).table?.aRows.find((r) => r.event === event)?.aCells.map((c) => c.bDone);
    expect(cells("pyram", [9000, 9100, 9200, 9300, 9400, 9500], 1900)).toEqual([false, false, false]);
    expect(cells("pyram", [4500, 4600, 4700, 4400, 4300, 4800], 1300)).toEqual([true, true, false]);
    expect(cells("222", [2000], 1900)).toEqual([true, false, false]);
    expect(cells("222", aUsual, 700)).toEqual([true, true, false]);
    // A double tap: under half the world record.
    expect(cells("222", aUsual, 200)).toEqual([false, false, false]);
  });

  it("No fluke needs an average within one session, without practice scrambles in between", () => {
    const aFast = [9000, 9500, 9700, 9900, 10_000];
    expect(one("avg", many("333", aFast)).nTier).toBe(2);
    const aSplit = aFast.map((n, i) => solve("333", n, { sessionId: i < 2 ? "a" : "b" }));
    expect(one("avg", aSplit).nTier).toBe(-1);
    const aGap = aFast.map((n, i) => solve("333", n, i === 2 ? { scrambleType: "333/ll" as never } : {}));
    expect(one("avg", aGap).nTier).toBe(-1);
  });

  it("World class compares averages; FMC and MultiBLD count with the single", () => {
    const aSolves = [
      ...many("333", [14_000, 14_000, 14_000, 14_000, 14_000]),
      solve("333fm", 30_000),
      solve("333mbf", 3_000_000, { multi: { solved: 25, attempted: 28 } }),
    ];
    const m = one("x2", aSolves);
    const row = (event: EventId) => m.table?.aRows.find((r) => r.event === event);
    expect(row("333")?.aCells).toEqual([{ sValue: "15.00", bDone: true }, { sValue: "10.00", bDone: false }]);
    expect(row("333fm")?.aCells.map((c) => c.bDone)).toEqual([true, true]);
    // The WR has 60 points: 20 are a third, 30 the half.
    expect(row("333mbf")?.sYou).toBe("22 pts");
    expect(row("333mbf")?.aCells).toEqual([{ sValue: "20 pts", bDone: true }, { sValue: "30 pts", bDone: false }]);
    expect(m.nTier).toBe(2);
  });

  it("Your own rival wants a time under the official single", () => {
    const aSlow = many("333", [12_000, 12_100, 12_200, 12_300, 12_400, 12_500]);
    expect(one("rival", [...aSlow, solve("333", 10_000)]).nTier).toBe(-1);
    expect(one("rival", [...aSlow, solve("333", 9990)]).nTier).toBe(0);
    const out = one("rival", aSlow, { records: { ...records, personal: undefined } });
    expect(progressText(out, out.aSteps[0]!)).toBe("Needs an official WCA result.");
    expect(one("rival", aSlow, { records: null, bSignedIn: false }).sHint).toContain("Sign in");
  });

  it("a record that was broken later still counts for the solves of its time", () => {
    const aSolves = [...many("333", [12_000, 12_100, 12_200, 12_300, 12_400, 12_500]), solve("333", 9300)];
    const nAt = aSolves.at(-1)!.createdAt;
    const past = { sOwner: "CH", sEvent: "333", level: "nr", kind: "single", nValue: 950, nUntil: nAt + 1 } as const;
    expect(one("rec", aSolves).nTier).toBe(-1);
    expect(one("rec", aSolves, { aPast: [past] }).nTier).toBe(1);
    expect(one("rec", aSolves, { aPast: [{ ...past, nUntil: nAt - 1 }] }).nTier).toBe(-1);
  });

  it("says what is missing without records", () => {
    const m = one("rec", many("333", [9000]), { records: null });
    expect(m).toMatchObject({ nTier: -1, table: null });
    expect(progressText(m, m.aSteps[1]!)).toContain("Choose your country");
  });

  it("event medals: all-rounder, thousand club, blind and fewest moves", () => {
    const aEvents: EventId[] = ["333", "222", "444", "555", "pyram"];
    const aSolves = [
      ...aEvents.map((e) => solve(e, 20_000)),
      ...many("skewb", Array.from({ length: 1000 }, () => 9000)),
      ...many("333bf", [90_000, 90_000, 90_000, 90_000, 90_000]),
      solve("444bf", 600_000),
      solve("555bf", 900_000, { penalty: "dnf" }),
      solve("333fm", 27_000),
    ];
    const all = medals(aSolves);
    expect(all.get("all")).toMatchObject({ nTier: 0, nNext: 1 });
    expect(all.get("k")?.nTier).toBe(0);
    expect(all.get("bld")?.nTier).toBe(2);
    expect(all.get("fmc")?.nTier).toBe(2);
    expect(progressText(all.get("fmc")!, all.get("fmc")!.aSteps[3]!)).toBe("Best: 27 moves");
    // The last step of the all-rounder is platinum.
    const every: EventId[] = ["333", "222", "444", "555", "666", "777", "333oh", "333bf", "444bf", "555bf", "333mbf", "333fm", "minx", "pyram", "skewb", "sq1", "clock", "fto"];
    expect(one("all", every.map((e) => (e === "333mbf" ? solve(e, 1000, { multi: { solved: 2, attempted: 2 } }) : solve(e, 30_000))))).toMatchObject({ nTier: 3, nNext: -1 });
  });

  it("practice medals: solves, hours, days in a row and flames", () => {
    const aSolves = Array.from({ length: 1000 }, (_, i) => solve("minx", 60_000 + (i % 7) * 100, { createdAt: N_START + (i % 10) * N_DAY + i }));
    const all = medals(aSolves);
    expect(all.get("n")?.nTier).toBe(0);
    expect(all.get("h")?.nTier).toBe(0);
    expect(all.get("d")?.nTier).toBe(0);
    expect(all.get("f")?.sHint).toBeNull();
    const aRow = [...Array.from({ length: 600 }, (_, i) => solve("333", 10_000 + (i % 2) * 1000)), ...many("333", Array.from({ length: 12 }, () => 9000)), solve("333", 12_000)];
    expect(one("f", aRow).nTier).toBe(1);
    // Before the first 500 solves nothing counts.
    expect(one("f", aRow.slice(-300))).toMatchObject({ nTier: -1, sHint: "Needs 500 solves in one event." });
  });

  it("algorithms and weekly places", () => {
    const all = medals([], { nAlgs: 80, aWeeks: [{ nWeek: 20261221, nTop3: 3, nWins: 3 }] });
    expect(all.get("alg")?.nTier).toBe(1);
    // The best step counts, also when a lower one is open.
    expect(all.get("week")?.nTier).toBe(3);
    expect(one("week", [], { bSignedIn: false }).sHint).toContain("Sign in");
  });

  it("finds the medals a solve upgraded, the highest first", () => {
    const aSolves = many("333", Array.from({ length: 999 }, (_, i) => 12_000 + (i % 9) * 100));
    const before = medalGroups(input(aSolves));
    const after = medalGroups(input([...aSolves, solve("333", 8900)]));
    expect(upgradedMedals(before, after).map((m) => [m.id, m.nTier])).toEqual([["rec", 1], ["rival", 0], ["k", 0], ["n", 0]]);
    expect(upgradedMedals(after, after)).toEqual([]);
  });
});
