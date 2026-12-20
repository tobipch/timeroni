import { describe, expect, it } from "vitest";
import { cbRequestSchema, scrambleSchema } from "@/lib/battle/protocol";
import { isNewTeamBest, N_CB_DNF, ranking, standings, teamStats, teamSum, winnersOf, type CbMode, type CbRound } from "@/lib/battle/rules";

const e = (pid: string, ms: number) => ({ pid, name: pid.toUpperCase(), ms });
const round = (n: number, event: string, aEntries: ReturnType<typeof e>[], mode: CbMode = "battle"): CbRound => ({ n, event, scramble: "R U", entries: aEntries, mode });

describe("Cube Battle rules", () => {
  it("the fastest time wins; ties share the win; all DNFs: nobody", () => {
    expect(winnersOf([e("a", 9000), e("b", 8000)])).toEqual(["b"]);
    expect(winnersOf([e("a", 8000), e("b", 8000), e("c", N_CB_DNF)])).toEqual(["a", "b"]);
    expect(winnersOf([e("a", N_CB_DNF), e("b", N_CB_DNF)])).toEqual([]);
  });

  it("ranks fastest first with shared places, gaps to the winner and DNFs last", () => {
    const aRanked = ranking([e("a", N_CB_DNF), e("b", 9500), e("c", 8000), e("d", 9500)]);
    expect(aRanked.map((r) => [r.pid, r.nPlace, r.bWinner, r.nBehindMs])).toEqual([
      ["c", 1, true, null],
      ["b", 2, false, 1500],
      ["d", 2, false, 1500],
      ["a", null, false, null],
    ]);
    expect(ranking([e("a", N_CB_DNF)])[0]?.nBehindMs).toBeNull();
    expect(ranking([])).toEqual([]);
  });

  it("standings: wins over every event, ao5 and mean of the current event", () => {
    const aRounds = [
      round(1, "222", [e("a", 3000), e("b", 4000)]),
      ...[2, 3, 4, 5, 6].map((n) => round(n, "333", [e("a", 10000 + n * 100), e("b", n === 6 ? N_CB_DNF : 9000)])),
      round(7, "333", [e("b", 9000)]),
    ];
    const [first, second] = standings(aRounds, ["a", "b", "c"], "333");
    expect(first).toEqual({ pid: "b", nWins: 5, nEventWins: 5, nEventRounds: 6, nAo5: 9000, nMean: 9000 });
    expect(second).toEqual({ pid: "a", nWins: 2, nEventWins: 1, nEventRounds: 5, nAo5: 10400, nMean: 10400 });
    // Nobody played yet: no average, no mean, sorted last.
    expect(standings(aRounds, ["c"], "333")).toEqual([{ pid: "c", nWins: 0, nEventWins: 0, nEventRounds: 0, nAo5: null, nMean: null }]);
    // Equal wins: the faster mean first; no mean is last (and two without one stay in order).
    const aTie = [round(1, "333", [e("a", 9000), e("b", 9000), e("c", N_CB_DNF)]), round(2, "222", [e("b", 1000), e("a", 2000)]), round(3, "222", [e("a", 1000), e("b", 2000)])];
    expect(standings(aTie, ["d", "c", "b", "a"], "222").map((r) => r.pid)).toEqual(["b", "a", "d", "c"]);
    expect(standings(aTie, ["c", "a", "b"], "333").map((r) => r.pid)).toEqual(["a", "b", "c"]);
    // Two DNFs in the last five: the ao5 is a DNF.
    const aDnf = [1, 2, 3, 4, 5].map((n) => round(n, "333", [e("a", n > 3 ? N_CB_DNF : 9000)]));
    expect(standings(aDnf, ["a"], "333")[0]?.nAo5).toBe(Infinity);
  });

  it("accepts the scramble formats of every event and refuses markup", () => {
    for (const s of ["R U R' U'", "(1,0) / (-3,3) /", "R++ D-- U'\nR-- D++ U", "UR3+ DR2- y2 U4+", "3Rw2 Fw'"]) expect(scrambleSchema.safeParse(s).success).toBe(true);
    for (const s of ["", "<b>R</b>", "R;U", "x".repeat(4001)]) expect(scrambleSchema.safeParse(s).success).toBe(false);
    const base = { pid: "p".repeat(16), token: "t".repeat(32), code: "ABCD" };
    expect(cbRequestSchema.safeParse({ action: "event", ...base, event: "nope" }).success).toBe(false);
    expect(cbRequestSchema.parse({ action: "create", pid: base.pid, token: base.token, name: " Tobi " })).toMatchObject({ name: "Tobi", event: "333" });
  });

  it("together: the sum of everyone's times, a DNF makes it a DNF", () => {
    expect(teamSum([e("a", 9000), e("b", 8000), e("c", 10500)])).toBe(27500);
    expect(teamSum([e("a", 9000), e("b", N_CB_DNF)])).toBe(N_CB_DNF);
    expect(teamSum([])).toBe(N_CB_DNF);
  });

  it("together: best, Ao5 and mean of the sums of one event and line-up only", () => {
    const team = (n: number, a: number, b: number, sEvent = "333") => round(n, sEvent, [e("a", a), e("b", b)], "team");
    const aRounds = [
      team(1, 9000, 9000), // 18000
      team(2, 8000, 9000), // 17000
      round(3, "333", [e("a", 1000), e("b", 1000)]), // battle: not counted
      team(4, 10000, 10000, "222"), // other event
      round(5, "333", [e("a", 5000), e("b", 5000), e("c", 5000)], "team"), // other line-up
      team(6, 10000, N_CB_DNF), // DNF
      team(7, 9500, 9500), // 19000
      team(8, 8000, 8000), // 16000
    ];
    const stats = teamStats(aRounds, ["b", "a"], "333");
    expect(stats.nRounds).toBe(5);
    expect(stats.nBest).toBe(16000);
    // 18000 17000 DNF 19000 16000: drop 16000 and DNF.
    expect(stats.nAo5).toBe(18000);
    expect(stats.nMean).toBe(17500);
    expect(teamStats(aRounds, ["a"], "333")).toEqual({ nRounds: 0, nBest: null, nAo5: null, nMean: null });
  });

  it("together: a new best sum needs an earlier round of the same line-up", () => {
    const team = (n: number, a: number) => round(n, "333", [e("a", a), e("b", 9000)], "team");
    expect(isNewTeamBest([team(1, 9000)])).toBe(false);
    expect(isNewTeamBest([team(1, 9000), team(2, 8000)])).toBe(true);
    expect(isNewTeamBest([team(1, 9000), team(2, 9000)])).toBe(false);
    expect(isNewTeamBest([team(1, 9000), team(2, N_CB_DNF)])).toBe(false);
    expect(isNewTeamBest([round(1, "333", [e("a", 9000), e("b", 9000)], "team"), round(2, "333", [e("a", 1000), e("b", 1000)])])).toBe(false);
  });
});
