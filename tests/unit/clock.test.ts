import { describe, expect, it } from "vitest";
import { clockState, randomClockScramble } from "@/lib/scramble/clock";

function seededRandom(nSeed: number): () => number {
  let n = nSeed >>> 0;
  return () => {
    n = (n * 1664525 + 1013904223) >>> 0;
    return n / 2 ** 32;
  };
}

const S_MOVE = "\\d[+-]";
const RE_WCA = new RegExp(
  `^UR${S_MOVE} DR${S_MOVE} DL${S_MOVE} UL${S_MOVE} U${S_MOVE} R${S_MOVE} D${S_MOVE} L${S_MOVE} ALL${S_MOVE} y2 U${S_MOVE} R${S_MOVE} D${S_MOVE} L${S_MOVE} ALL${S_MOVE}( UR)?( DR)?( DL)?( UL)?$`,
);

describe("randomClockScramble", () => {
  it("lists the moves in WCA order, 0+ to 6+ and 1- to 5-, then the pins left up", () => {
    const rand = seededRandom(3);
    const aAmounts = new Set<string>();
    let nPins = 0;
    for (let i = 0; i < 300; i++) {
      const s = randomClockScramble(rand);
      expect(s).toMatch(RE_WCA);
      for (const m of s.matchAll(/\d[+-]/g)) aAmounts.add(m[0]);
      nPins += s.split(" ").length - 15;
      expect(() => clockState(s)).not.toThrow();
    }
    expect([...aAmounts].sort()).toEqual(["0+", "1+", "1-", "2+", "2-", "3+", "3-", "4+", "4-", "5+", "5-", "6+"]);
    // Each pin is up half of the time.
    expect(nPins / 300).toBeGreaterThan(1.7);
    expect(nPins / 300).toBeLessThan(2.3);
  });
});

describe("clockState", () => {
  it("matches the user's CubeTime screenshot dial by dial (hours, 0 = 12)", () => {
    const state = clockState("UR3- DR1- DL3+ UL6+ U6+ R1+ D1- L5+ ALL5- y2 U3- R3+ D1- L5+ ALL1+ UR DR DL UL");
    // Left: the side facing the solver after y2; right: the starting front.
    expect(state.aFront).toEqual([4, 6, 1, 2, 5, 0, 11, 8, 1]);
    expect(state.aBack).toEqual([11, 10, 8, 2, 11, 9, 11, 2, 1]);
    expect(state.aPinsUp).toEqual([true, true, true, true]);
  });

  it("turns the dials around the raised pins; corners turn the other way on the other side", () => {
    const state = clockState("UR1+");
    expect(state.aFront).toEqual([0, 1, 1, 0, 1, 1, 0, 0, 0]);
    // The UR corner gear is the back's UL corner (seen from the back).
    expect(state.aBack).toEqual([11, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(state.aPinsUp).toEqual([false, false, false, false]);
    expect(clockState("ALL2-").aFront).toEqual(new Array(9).fill(10));
    expect(clockState("ALL2-").aBack).toEqual([2, 0, 2, 0, 0, 0, 2, 0, 2]);
    // After y2 the moves act on the former back, which is then the facing side.
    expect(clockState("y2 L3+ DL").aFront).toEqual([3, 3, 0, 3, 3, 0, 3, 3, 0]);
    expect(clockState("y2 L3+ DL").aPinsUp).toEqual([false, false, true, false]);
  });

  it("reads older scrambles (pairs first) and rejects other notations", () => {
    expect(() => clockState("U1+ R5+ D6+ L3+ ALL3+ UR1+ DR3- DL1+ UL5+ y2 U0+ R2+ D0+ L5- ALL2-")).not.toThrow();
    expect(() => clockState("R U R'")).toThrow(/Not a clock move/);
  });
});
