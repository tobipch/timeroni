import { describe, expect, it } from "vitest";
import { solveSchema } from "@/lib/db/schema";
import {
  compareMulti,
  formatMulti,
  formatMultiTime,
  isBestMulti,
  isMultiDnf,
  multiPenalty,
  multiPoints,
  multiSummary,
  multiTimeLimitMs,
  N_MULTI_MAX_CUBES,
  parseMultiTime,
  type MultiSolve,
} from "@/lib/stats/multi";

const N_MIN = 60_000;
const attempt = (solved: number, attempted: number, nMinutes: number): MultiSolve => ({ timeMs: nMinutes * N_MIN, multi: { solved, attempted } });

describe("MultiBLD rules (WCA 9f12c, H1b)", () => {
  it("points are solved minus unsolved; DNF below 0 points or with only one cube solved", () => {
    expect(multiPoints({ solved: 7, attempted: 8 })).toBe(6);
    expect(multiPoints({ solved: 2, attempted: 4 })).toBe(0);
    expect(isMultiDnf({ solved: 2, attempted: 4 })).toBe(false);
    expect(isMultiDnf({ solved: 2, attempted: 5 })).toBe(true);
    expect(isMultiDnf({ solved: 1, attempted: 2 })).toBe(true);
    expect(multiPenalty({ solved: 1, attempted: 2 })).toBe("dnf");
    expect(multiPenalty({ solved: 2, attempted: 2 })).toBe("none");
  });

  it("the time limit is 10 minutes per cube, at most 60 minutes", () => {
    expect(multiTimeLimitMs(2)).toBe(20 * N_MIN);
    expect(multiTimeLimitMs(5)).toBe(50 * N_MIN);
    expect(multiTimeLimitMs(6)).toBe(60 * N_MIN);
    expect(multiTimeLimitMs(40)).toBe(60 * N_MIN);
  });

  it("ranks by points, then time, then fewer unsolved cubes; DNFs last", () => {
    const aSorted = [attempt(1, 2, 5), attempt(5, 6, 40), attempt(4, 4, 40), attempt(9, 10, 59), attempt(8, 8, 50), attempt(4, 4, 30)].sort(compareMulti);
    expect(aSorted.map((s) => formatMulti(s))).toEqual(["8/8 50:00", "9/10 59:00", "4/4 30:00", "4/4 40:00", "5/6 40:00", "DNF"]);
    // Same points and time: fewer unsolved wins.
    expect(compareMulti(attempt(3, 3, 30), attempt(4, 5, 30))).toBeLessThan(0);
    expect(compareMulti(attempt(1, 2, 1), attempt(1, 3, 1))).toBe(0);
    expect(compareMulti(attempt(1, 2, 1), attempt(2, 2, 1))).toBeGreaterThan(0);
  });

  it("formats results and times", () => {
    expect(formatMultiTime(3_130_999)).toBe("52:10");
    expect(formatMultiTime(-5)).toBe("0:00");
    expect(formatMulti(attempt(1, 2, 3), true)).toBe("DNF (1/2)");
    expect(formatMulti({ timeMs: 1000 })).toBe("-");
  });

  it("parses typed times: m:ss, csTimer digits and seconds", () => {
    expect(parseMultiTime("52:10")).toBe(3_130_000);
    expect(parseMultiTime(" 5210 ")).toBe(3_130_000);
    expect(parseMultiTime("45")).toBe(45_000);
    expect(parseMultiTime("52:70")).toBeNull();
    expect(parseMultiTime("170")).toBeNull();
    expect(parseMultiTime("0")).toBeNull();
    expect(parseMultiTime("abc")).toBeNull();
  });

  it("summarises a session: best, last, mean points (DNF = 0) and accuracy", () => {
    const aNewestFirst = [attempt(1, 2, 10), attempt(5, 6, 40), attempt(7, 8, 55), { timeMs: 5000 }];
    const summary = multiSummary(aNewestFirst);
    expect(summary.best).toBe(aNewestFirst[2]);
    expect(summary.last).toBe(aNewestFirst[0]);
    expect(summary.nMeanPoints).toBeCloseTo((0 + 4 + 6) / 3);
    expect(summary.nAccuracy).toBeCloseTo(13 / 16);
    expect(summary.nAttempts).toBe(3);
    const empty = multiSummary([attempt(1, 2, 1)]);
    expect(empty.best).toBeNull();
    expect(multiSummary([])).toEqual({ best: null, last: null, nMeanPoints: null, nAccuracy: null, nAttempts: 0 });
  });

  it("isBestMulti: ties count, never a DNF", () => {
    const best = attempt(4, 4, 30);
    const tie = attempt(4, 4, 30);
    const aAll = [best, tie, attempt(3, 3, 20)];
    expect(isBestMulti(aAll, best)).toBe(true);
    expect(isBestMulti(aAll, aAll[2] as MultiSolve)).toBe(false);
    expect(isBestMulti([attempt(1, 2, 1)], attempt(1, 2, 1))).toBe(false);
    expect(isBestMulti([], { timeMs: 1 })).toBe(false);
  });
});

describe("MultiBLD cube count", () => {
  it("allows 100 cubes; their scrambles (cubing.js 3BLD: at most ~70 characters) fit into one solve", () => {
    expect(N_MULTI_MAX_CUBES).toBe(100);
    const sScramble = Array.from({ length: N_MULTI_MAX_CUBES }, () => "Rw' U2 F2 R' D2 L B2 R2 U2 F2 L' U2 B' D' F L' U' F2 L' B U' Rw2 Uw".padEnd(70, " ")).join("\n");
    const solve = {
      id: "11111111-1111-4111-8111-111111111111",
      sessionId: "22222222-2222-4222-8222-222222222222",
      timeMs: 3_540_000,
      penalty: "none",
      scramble: sScramble,
      event: "333mbf",
      multi: { solved: 90, attempted: 100 },
      createdAt: 1,
      updatedAt: 1,
      deleted: false,
    };
    expect(solveSchema.safeParse(solve).success).toBe(true);
  });
});
