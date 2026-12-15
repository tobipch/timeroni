import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { linearMoves, loadResults, parseResults, saveResults, summary, N_RESULTS_KEPT, type LinearResult } from "@/lib/smartcube/linearFmc";

const result = (nMoves: number | null, nAt = 0): LinearResult => ({ nMoves, nMs: 60_000, sScramble: "R U", sSolution: "U' R'", nAt });

describe("Linear FMC", () => {
  // Node has no localStorage: a Map-backed one stands in.
  const M_STORE = new Map<string, string>();
  const storage = {
    getItem: (s: string) => M_STORE.get(s) ?? null,
    setItem: (s: string, v: string) => void M_STORE.set(s, v),
  };
  beforeEach(() => {
    M_STORE.clear();
    vi.stubGlobal("localStorage", storage);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("joins a same-direction pair to a half turn and counts everything else", () => {
    expect(linearMoves(["R", "R", "U"])).toEqual(["R2", "U"]);
    expect(linearMoves(["R'", "R'"])).toEqual(["R2"]);
    // Taken back: both count.
    expect(linearMoves(["R", "R'"])).toEqual(["R", "R'"]);
    // Three quarter turns: a half turn and one more.
    expect(linearMoves(["R", "R", "R"])).toEqual(["R2", "R"]);
    expect(linearMoves(["R", "R", "R", "R"])).toEqual(["R2", "R2"]);
    expect(linearMoves([])).toEqual([]);
  });

  it("stores results and skips broken ones", () => {
    saveResults(Array.from({ length: N_RESULTS_KEPT + 5 }, (_, i) => result(40 + i, i)));
    expect(loadResults()).toHaveLength(N_RESULTS_KEPT);
    expect(parseResults([result(30), { nMoves: "x" }, null])).toEqual([result(30)]);
    expect(parseResults("nope")).toEqual([]);
    localStorage.setItem("timeroni.linearFmc.v1", "{broken");
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(loadResults()).toEqual([]);
  });

  it("reports a failed save", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.spyOn(storage, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    saveResults([result(30)]);
    expect(warn).toHaveBeenCalled();
  });

  it("best and mean of the recent solved attempts", () => {
    expect(summary([])).toEqual({ nBest: null, nMean: null, nCount: 0 });
    expect(summary([result(40), result(null), result(51)])).toEqual({ nBest: 40, nMean: 45.5, nCount: 3 });
    expect(summary([result(40), result(30)], 1)).toEqual({ nBest: 30, nMean: 40, nCount: 2 });
  });
});
