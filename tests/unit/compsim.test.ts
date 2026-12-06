import { describe, expect, it } from "vitest";
import type { Solve } from "@/lib/db/schema";
import { buildRounds, compsimStats, nextRoundId, roundFormat, roundSize } from "@/lib/stats/compsim";
import { DNF } from "@/lib/stats/average";

let nId = 0;
function solve(roundId: string | undefined, timeMs: number, event = "333", penalty: Solve["penalty"] = "none"): Solve {
  nId++;
  return {
    id: `00000000-0000-4000-8000-${String(nId).padStart(12, "0")}`,
    sessionId: "00000000-0000-4000-8000-000000000000",
    timeMs,
    penalty,
    scramble: "",
    event: event as Solve["event"],
    ...(roundId ? { roundId } : {}),
    createdAt: nId,
    updatedAt: nId,
    deleted: false,
  };
}
const newestFirst = (a: Solve[]) => [...a].reverse();

describe("comp sim", () => {
  it("round sizes and formats", () => {
    expect(roundSize("333")).toBe(5);
    expect(roundSize("666")).toBe(3);
    expect(roundSize("333fm")).toBe(3);
    expect(roundFormat("333")).toBe("ao5");
    expect(roundFormat("777")).toBe("mo3");
    expect(roundFormat("444bf")).toBe("bo3");
    // 3BLD: an Ao5 round of 5; rounds started before that change keep their best-of-3 shape.
    expect(roundSize("333bf")).toBe(5);
    expect(roundFormat("333bf")).toBe("ao5");
    expect(roundSize("333bf", 1)).toBe(3);
    expect(roundFormat("333bf", 1)).toBe("bo3");
    expect(roundSize("333bf", Date.UTC(2027, 0, 1))).toBe(5);
  });

  it("3BLD: old 3-solve rounds stay finished, new rounds take 5 solves", () => {
    const aOld = [solve("old", 30000, "333bf"), solve("old", 40000, "333bf"), solve("old", 35000, "333bf")];
    const nNew = Date.UTC(2027, 0, 1);
    const aNew = [30000, 31000, 32000, 33000].map((n, i) => ({ ...solve("new", n, "333bf"), createdAt: nNew + i }));
    const [current, old] = buildRounds(newestFirst([...aOld, ...aNew]));
    expect(old).toMatchObject({ format: "bo3", nSize: 3, nResultMs: 30000 });
    expect(current).toMatchObject({ format: "ao5", nSize: 5, nResultMs: null });
    expect(nextRoundId(newestFirst(aNew), "333bf", () => "next")).toBe("new");
    const [done] = buildRounds(newestFirst([...aNew, { ...solve("new", 34000, "333bf"), createdAt: nNew + 9 }]));
    expect(done).toMatchObject({ format: "ao5", nResultMs: 32000 });
    expect(nextRoundId(newestFirst(aOld), "333bf", () => "next")).toBe("next");
  });

  it("builds complete, current and incomplete rounds", () => {
    const aOld = [solve("r1", 10000), solve("r1", 11000), solve("r1", 12000), solve("r1", 13000)]; // one removed
    const aDone = [10000, 11000, 12000, 13000, 14000].map((n) => solve("r2", n));
    const aCurrent = [solve("r3", 9000), solve("r3", 9500)];
    const aRounds = buildRounds(newestFirst([...aOld, solve(undefined, 1), ...aDone, ...aCurrent]));
    expect(aRounds.map((r) => [r.roundId, r.nNumber, r.solves.length, r.nResultMs, r.bCurrent])).toEqual([
      ["r3", 3, 2, null, true],
      ["r2", 2, 5, 12000, false],
      ["r1", 1, 4, null, false],
    ]);
    expect(aRounds[1]?.solves.map((s) => s.timeMs)).toEqual([10000, 11000, 12000, 13000, 14000]);
  });

  it("bo3 rounds include the mean, mo3 rounds the mean as result", () => {
    const aBld = [solve("b", 30000, "444bf", "dnf"), solve("b", 40000, "444bf"), solve("b", 35000, "444bf")];
    const [bld] = buildRounds(newestFirst(aBld));
    expect(bld).toMatchObject({ format: "bo3", nResultMs: 35000, nMeanMs: DNF });
    const [big] = buildRounds(newestFirst([60000, 61000, 62000].map((n) => solve("m", n, "666"))));
    expect(big).toMatchObject({ format: "mo3", nResultMs: 61000, nMeanMs: null });
  });

  it("nextRoundId fills only the newest round", () => {
    const createId = () => "new";
    expect(nextRoundId([], "333", createId)).toBe("new");
    const aFull = newestFirst([1, 2, 3, 4, 5].map((n) => solve("r", n)));
    expect(nextRoundId(aFull, "333", createId)).toBe("new");
    expect(nextRoundId(aFull.slice(0, 4), "333", createId)).toBe("r");
    expect(nextRoundId(aFull.slice(0, 3), "666", createId)).toBe("new");
    expect(nextRoundId(newestFirst([solve(undefined, 1)]), "333", createId)).toBe("new");
    // Event changed mid-round: start a new round instead of mixing events.
    expect(nextRoundId(aFull.slice(0, 2), "222", createId)).toBe("new");
  });
});

describe("compsimStats", () => {
  const round = (sId: string, nTimeMs: number, penalty: Solve["penalty"] = "none") => [1, 2, 3, 4, 5].map(() => solve(sId, nTimeMs, "333", penalty));

  it("counts completed rounds, finds current and best, target hits and mo10", () => {
    const aSolves: Solve[] = [];
    // 11 rounds with results 20, 19, ..., 10 s; then an incomplete one.
    for (let i = 0; i < 11; i++) aSolves.push(...round(`r${i}`, 20000 - i * 1000));
    aSolves.push(solve("open", 9000));
    const stats = compsimStats(buildRounds(newestFirst(aSolves)), 15000);
    expect(stats.nCount).toBe(11);
    expect(stats.current?.nResultMs).toBe(10000);
    expect(stats.best?.nResultMs).toBe(10000);
    expect(stats.nReached).toBe(6);
    // Last 10: 19 ... 10 -> 14.5; best of the two windows (20..11 = 15.5, 19..10 = 14.5).
    expect(stats.nCurrentMo10).toBe(14500);
    expect(stats.nBestMo10).toBe(14500);
    expect(stats.aResults[0]).toBe(20000);
  });

  it("without rounds, target or 10 rounds; a DNF round makes the mo10 DNF", () => {
    expect(compsimStats([], undefined)).toEqual({
      aResults: [],
      nCount: 0,
      current: null,
      best: null,
      nReached: null,
      nCurrentMo10: null,
      nBestMo10: null,
    });
    const aSolves: Solve[] = [];
    for (let i = 0; i < 10; i++) aSolves.push(...round(`d${i}`, 10000, i === 3 ? "dnf" : "none"));
    const stats = compsimStats(buildRounds(newestFirst(aSolves)), undefined);
    expect(stats.aResults[3]).toBe(DNF);
    expect(stats.nCurrentMo10).toBe(DNF);
    expect(stats.best?.nResultMs).toBe(10000);
  });
});
