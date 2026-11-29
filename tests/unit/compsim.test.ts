import { describe, expect, it } from "vitest";
import type { Solve } from "@/lib/db/schema";
import { buildRounds, nextRoundId, roundFormat, roundSize } from "@/lib/stats/compsim";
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
    expect(roundFormat("333bf")).toBe("bo3");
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
    const aBld = [solve("b", 30000, "333bf", "dnf"), solve("b", 40000, "333bf"), solve("b", 35000, "333bf")];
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
