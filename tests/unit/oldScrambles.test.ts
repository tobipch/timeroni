import { describe, expect, it } from "vitest";
import type { Solve } from "@/lib/db/schema";
import { N_OLD_SCRAMBLE_MS, N_OLD_SCRAMBLE_ODDS, oldScrambleOf, pickOldScramble } from "@/lib/scramble/oldScrambles";

const N_NOW = 1_800_000_000_000;
const S_OLD = "R U F2 D L2 B U2 R' F D2 L B2 U R2 F' D B U' L2 F2";
let nId = 0;
const solve = (patch: Partial<Solve>): Solve => ({ id: `s${nId++}`, sessionId: "x", timeMs: 12_930, penalty: "none", scramble: S_OLD, event: "333", createdAt: N_NOW - N_OLD_SCRAMBLE_MS - 1000, updatedAt: N_NOW, deleted: false, ...patch });
const pick = (aSolves: Solve[], event: Solve["event"] = "333") => pickOldScramble(aSolves, event, N_NOW, () => 0);

describe("old scrambles", () => {
  it("comes about once in 200 solves", () => {
    expect(pickOldScramble([solve({})], "333", N_NOW, () => 1 / N_OLD_SCRAMBLE_ODDS)).toBeNull();
    expect(pick([solve({})])).toBe(S_OLD);
  });

  it("only an old full scramble of the event, solved once and not a DNF", () => {
    expect(pick([])).toBeNull();
    expect(pick([solve({ createdAt: N_NOW - 1000 })])).toBeNull();
    expect(pick([solve({ penalty: "dnf" })])).toBeNull();
    expect(pick([solve({ scrambleType: "pll" })])).toBeNull();
    expect(pick([solve({ scramble: "R U R' U'" })])).toBeNull();
    expect(pick([solve({}), solve({ createdAt: N_NOW - 5 })])).toBeNull();
    expect(pick([solve({ event: "333oh" })])).toBeNull();
  });

  it("not on events where every scramble is about the same", () => {
    for (const event of ["444", "555", "666", "777", "minx", "clock", "333fm", "333mbf", "relay"] as const) expect(pick([solve({ event })], event)).toBeNull();
  });

  it("2x2 only with R, U and F and enough moves; Square-1 counts its slices", () => {
    const of = (event: Solve["event"], scramble: string) => pick([solve({ event, scramble })], event);
    expect(of("222", "R U F2 R' U2 F R2 U' F R U2")).not.toBeNull();
    expect(of("222", "R U F2 R'")).toBeNull();
    expect(of("222", "R U F2 R' U2 L R2 U' B R U2")).toBeNull();
    expect(of("sq1", Array.from({ length: 10 }, () => "(1,0)").join("/ "))).not.toBeNull();
    expect(of("sq1", "(1,0)/ (3,0)")).toBeNull();
  });

  it("compares with the last time on the scramble, +2 included", () => {
    const old = solve({ penalty: "plus2" });
    const now = solve({ timeMs: 14_000, createdAt: N_NOW });
    expect(oldScrambleOf([now, old], now)).toEqual({ nOldMs: 14_930, nOldAt: old.createdAt, nNewMs: 14_000, bImproved: true });
    const slow = solve({ timeMs: 15_000, createdAt: N_NOW });
    expect(oldScrambleOf([slow, old], slow)?.bImproved).toBe(false);
    const dnf = solve({ timeMs: 9000, penalty: "dnf", createdAt: N_NOW });
    expect(oldScrambleOf([dnf, old], dnf)?.bImproved).toBe(false);
  });

  it("says nothing for a new scramble, a locked one or after an old DNF", () => {
    const now = solve({ createdAt: N_NOW });
    expect(oldScrambleOf([now], now)).toBeNull();
    expect(oldScrambleOf([now, solve({ createdAt: N_NOW - 5000 }), solve({})], now)).toBeNull();
    expect(oldScrambleOf([now, solve({ penalty: "dnf" })], now)).toBeNull();
    const none = solve({ createdAt: N_NOW, scramble: "" });
    expect(oldScrambleOf([none, solve({ scramble: "" })], none)).toBeNull();
  });
});
