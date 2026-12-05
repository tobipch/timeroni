import { describe, expect, it, vi } from "vitest";
import { countFmcMoves, solvesScramble } from "@/lib/scramble/fmc";
import { countKindOf, eventsForSessionType, A_TIMED_EVENTS } from "@/lib/scramble/events";
import { clockText, clockView, loadClock, N_FMC_LIMIT_MS, N_WARN_LEFT_MS, saveClock, type EventClockState } from "@/lib/timer/eventClock";
import { formatAverageMs, formatMs, formatResult, roundToPrecision } from "@/lib/timer/time";
import { formatStat, precisionFor, solveText } from "@/lib/stats/format";

describe("FMC move count (OBTM)", () => {
  it("face and wide moves count 1, rotations 0; slices and lower-case wide moves are invalid", () => {
    expect(countFmcMoves("R U2 F' Rw2 x y' z2 B")).toEqual({ nMoves: 5, aInvalid: [] });
    expect(countFmcMoves("  ")).toEqual({ nMoves: 0, aInvalid: [] });
    expect(countFmcMoves("R M r E2 U")).toEqual({ nMoves: 2, aInvalid: ["M", "r", "E2"] });
  });

  it("checks whether the solution solves the scramble, in any orientation", () => {
    expect(solvesScramble("R U F", "F' U' R'")).toBe(true);
    expect(solvesScramble("R U F", "x U' B' R'")).toBe(true);
    expect(solvesScramble("R U F", "y")).toBe(false);
    expect(solvesScramble("R U F", "F' U R'")).toBe(false);
    expect(solvesScramble("R", "M")).toBe(false);
    expect(solvesScramble("R ?? U", "U' R'")).toBe(false);
  });
});

describe("count events", () => {
  it("FMC and MultiBLD are entered, everything else timed", () => {
    expect(countKindOf("333fm")).toBe("fmc");
    expect(countKindOf("333mbf")).toBe("multi");
    expect(countKindOf("333")).toBeNull();
    expect(countKindOf(undefined)).toBeNull();
    expect(eventsForSessionType("multiphase").some((e) => e.id === "333fm" || e.id === "333mbf")).toBe(false);
    expect(eventsForSessionType("compsim").map((e) => e.id)).toContain("333fm");
    expect(eventsForSessionType("compsim").map((e) => e.id)).not.toContain("333mbf");
    expect(eventsForSessionType("standard").map((e) => e.id)).toContain("333mbf");
    expect(A_TIMED_EVENTS.map((e) => e.id)).not.toContain("333fm");
  });

  it("FMC results show as moves: singles whole, averages with 2 decimals", () => {
    expect(precisionFor("333fm", 3)).toBe("moves");
    expect(precisionFor("333", 2)).toBe(2);
    expect(formatMs(28_000, "moves")).toBe("28");
    expect(formatMs(28_333.4, "moves")).toBe("28.33");
    expect(formatMs(-1, "moves")).toBe("0");
    expect(roundToPrecision(28_335, "moves")).toBe(28_340);
    expect(formatAverageMs(28_333.33, "moves")).toBe("28.33");
    expect(formatAverageMs(28_000, "moves")).toBe("28.00");
    expect(formatResult(0, "dnf", "moves")).toBe("DNF");
    expect(formatStat(28_666.67, "moves")).toBe("28.67");
    expect(solveText({ timeMs: 30_000, penalty: "none" }, "moves")).toBe("30");
    expect(solveText({ timeMs: 3_130_000, penalty: "none", multi: { solved: 7, attempted: 8 } }, 3)).toBe("7/8 52:10");
  });
});

describe("event clock", () => {
  const clock: EventClockState = { sSessionId: "s1", kind: "fmc", nStart: 1000, nLimitMs: N_FMC_LIMIT_MS };

  it("counts on the wall clock, warns at 5 minutes left and stops at the limit", () => {
    expect(clockView(clock, 500)).toEqual({ nElapsedMs: 0, nLeftMs: N_FMC_LIMIT_MS, bWarn: false, bOver: false });
    expect(clockView(clock, 1000 + N_FMC_LIMIT_MS - N_WARN_LEFT_MS).bWarn).toBe(true);
    expect(clockView(clock, 1000 + N_FMC_LIMIT_MS + 5000)).toEqual({ nElapsedMs: N_FMC_LIMIT_MS, nLeftMs: 0, bWarn: true, bOver: true });
  });

  it("shows minutes and seconds; counting down rounds up", () => {
    expect(clockText(N_FMC_LIMIT_MS, true)).toBe("60:00");
    expect(clockText(59_001, true)).toBe("1:00");
    expect(clockText(59_999, false)).toBe("0:59");
  });

  it("is kept per session in localStorage and survives broken storage", () => {
    const m = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (s: string) => m.get(s) ?? null, setItem: (s: string, v: string) => m.set(s, v), removeItem: (s: string) => m.delete(s) });
    expect(loadClock("s1")).toBeNull();
    saveClock(clock);
    expect(loadClock("s1")).toEqual(clock);
    expect(loadClock("s2")).toBeNull();
    saveClock(null);
    expect(loadClock("s1")).toBeNull();
    m.set("timeroni.eventClock.v1", "{broken");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(loadClock("s1")).toBeNull();
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => undefined,
    });
    saveClock(clock);
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
    vi.unstubAllGlobals();
  });
});
