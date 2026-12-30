import { describe, expect, it } from "vitest";
import { N_CB_DNF } from "@/lib/battle/rules";
import { addCupResult, championOf, cupView, currentRound, drawPlayers, isOut, newCup, openMatchOf, podium, roundName, seedOrder, setCupScramble, settleCup, type Cup } from "@/lib/battle/tournament";

const players = (n: number) => Array.from({ length: n }, (_, i) => ({ pid: `p${i + 1}`, name: `P${i + 1}`, nAverageMs: (i + 1) * 1000 as number | null }));
const here = () => true;

/** One solve of a match: both results in. */
function solve(cup: Cup, nRound: number, nIndex: number, nA: number, nB: number): Cup {
  const m = cup.aRounds[nRound]?.[nIndex];
  if (!m?.a || !m.b) throw new Error("match not ready");
  const at = { nRound, nIndex, nSolve: m.nSolve };
  let next = setCupScramble(cup, m.b, at, "R U");
  next = addCupResult(next, m.a, at, nA);
  next = addCupResult(next, m.b, at, nB);
  return settleCup(next, here);
}

describe("tournament rules", () => {
  it("seeds so that the best two only meet in the final", () => {
    expect(seedOrder(4)).toEqual([0, 3, 1, 2]);
    expect(seedOrder(8)).toEqual([0, 7, 3, 4, 1, 6, 2, 5]);
    expect([...seedOrder(16)].sort((a, b) => a - b)).toEqual(Array.from({ length: 16 }, (_, i) => i));
  });

  it("draws by average, players without one last; random keeps everyone", () => {
    const a = players(4);
    (a[1] as { nAverageMs: number | null }).nAverageMs = null;
    expect(drawPlayers(a, "average", () => 0).map((p) => p.pid)).toEqual(["p1", "p3", "p4", "p2"]);
    expect(drawPlayers(a, "random", () => 0).map((p) => p.pid).sort()).toEqual(["p1", "p2", "p3", "p4"]);
  });

  it("gives the free places to the first seeds for every number of players", () => {
    for (let n = 2; n <= 16; n++) {
      const cup = newCup(1, "333", 2, players(n));
      const aFirst = cup.aRounds[0] ?? [];
      const nFree = aFirst.length * 2 - n;
      const aFree = aFirst.filter((m) => m.bFree);
      expect(aFree).toHaveLength(nFree);
      expect(aFree.map((m) => m.winner).sort()).toEqual(players(nFree).map((p) => p.pid).sort());
      expect(cup.aRounds.at(-1)).toHaveLength(1);
      // Everyone stands in the first round exactly once.
      expect(aFirst.flatMap((m) => [m.a, m.b]).filter(Boolean).sort()).toEqual(players(n).map((p) => p.pid).sort());
    }
  });

  it("plays to the number of wins; ties and two DNFs are repeated, a DNF loses", () => {
    let cup = newCup(1, "333", 2, players(2));
    cup = solve(cup, 0, 0, 9000, 9000);
    expect(cup.aRounds[0]?.[0]).toMatchObject({ nA: 0, nB: 0, nSolve: 2, last: { winner: null }, winner: null });
    cup = solve(cup, 0, 0, N_CB_DNF, N_CB_DNF);
    expect(cup.aRounds[0]?.[0]).toMatchObject({ nA: 0, nB: 0, nSolve: 3 });
    cup = solve(cup, 0, 0, N_CB_DNF, 30_000);
    expect(cup.aRounds[0]?.[0]).toMatchObject({ nA: 0, nB: 1, last: { nSolve: 3, winner: "p2" } });
    cup = solve(cup, 0, 0, 9000, 9001);
    cup = solve(cup, 0, 0, 9000, 8999);
    expect(championOf(cup)).toBe("p2");
    expect(podium(cup)).toEqual({ first: "p2", second: "p1", aThird: [] });
  });

  it("runs a whole tournament: next rounds fill, the losers are out, both semi-final losers are third", () => {
    let cup = newCup(3, "333", 1, players(5));
    // p1 to p3 skip the first round; p4 against p5.
    expect(openMatchOf(cupView(cup, "p4"), "p4")).toMatchObject({ nRound: 0, nIndex: 1 });
    expect(openMatchOf(cupView(cup, "p1"), "p1")).toBeNull();
    // p2 and p3 can start their semi-final at once.
    expect(openMatchOf(cupView(cup, "p2"), "p2")).toMatchObject({ nRound: 1, nIndex: 1 });
    expect(currentRound(cup)).toBe(0);
    cup = solve(cup, 0, 1, 12_000, 11_000);
    expect(isOut(cup, "p4")).toBe(true);
    expect(currentRound(cup)).toBe(1);
    cup = solve(cup, 1, 0, 9000, 10_000);
    cup = solve(cup, 1, 1, 9000, 10_000);
    expect(cup.aRounds[2]?.[0]).toMatchObject({ a: "p1", b: "p2" });
    cup = solve(cup, 2, 0, 9000, 8000);
    expect(podium(cup)).toEqual({ first: "p2", second: "p1", aThird: ["p5", "p3"] });
  });

  it("a player who left loses the open match, also the next one", () => {
    let cup = newCup(1, "333", 3, players(4));
    cup = settleCup(cup, (s) => s !== "p1");
    expect(cup.aRounds[0]?.[0]).toMatchObject({ winner: "p4", bLeft: true });
    // Everybody is gone: it still ends.
    cup = settleCup(cup, () => false);
    expect(championOf(cup)).not.toBeNull();
    // Decided matches stay as they are when a player comes back.
    expect(settleCup(cup, here)).toEqual(cup);
  });

  it("ignores wrong places, other players, a second result and one without a scramble", () => {
    const cup = newCup(1, "333", 1, players(4));
    const at = { nRound: 0, nIndex: 0, nSolve: 1 };
    expect(addCupResult(cup, "p1", at, 9000)).toBe(cup);
    expect(setCupScramble(cup, "p2", at, "R")).toBe(cup);
    expect(setCupScramble(cup, "p1", { ...at, nIndex: 7 }, "R")).toBe(cup);
    expect(setCupScramble(cup, "p1", { ...at, nRound: 1 }, "R")).toBe(cup);
    const withScramble = setCupScramble(cup, "p1", at, "R");
    expect(setCupScramble(withScramble, "p4", at, "U")).toBe(withScramble);
    const one = addCupResult(withScramble, "p1", at, 9000);
    expect(addCupResult(one, "p1", at, 1)).toBe(one);
    expect(addCupResult(one, "p4", { ...at, nSolve: 2 }, 1)).toBe(one);
    // The last result of a solve brings the scramble of the next one along; without it the players send one.
    expect(addCupResult(one, "p4", at, 8000).aRounds[0]?.[0]).toMatchObject({ nSolve: 2, sScramble: null });
    expect(addCupResult(one, "p4", at, 8000, "F2").aRounds[0]?.[0]).toMatchObject({ nSolve: 2, sScramble: "F2" });
  });

  it("hides the other one's time and foreign scrambles", () => {
    const at = { nRound: 0, nIndex: 0, nSolve: 1 };
    const cup = addCupResult(setCupScramble(newCup(1, "333", 1, players(4)), "p1", at, "R U"), "p1", at, 9000);
    expect(cupView(cup, "p1").aRounds[0]?.[0]).toMatchObject({ sScramble: "R U", nMyMs: 9000, aDone: ["p1"] });
    const forFoe = cupView(cup, "p4").aRounds[0]?.[0];
    expect(forFoe).toMatchObject({ sScramble: "R U", nMyMs: null, aDone: ["p1"] });
    expect(JSON.stringify(cupView(cup, "p4"))).not.toContain("9000");
    expect(cupView(cup, "p2").aRounds[0]?.[0]).toMatchObject({ sScramble: null, nMyMs: null });
  });

  it("names the rounds", () => {
    expect([0, 1, 2, 3].map((r) => roundName(4, r, "title"))).toEqual(["Round of 16", "Quarter-finals", "Semi-finals", "Final"]);
    expect(roundName(4, 0, "short")).toBe("First");
    expect(roundName(1, 0, "one")).toBe("Final");
  });
});
