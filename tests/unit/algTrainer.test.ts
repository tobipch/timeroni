import { Alg } from "cubing/alg";
import { KPattern } from "cubing/kpuzzle";
import { cube3x3x3 } from "cubing/puzzles";
import { afterEach, describe, expect, it, vi } from "vitest";
import { A_PLL_CASES, A_PLL_NAMES, M_PLL_GROUPS, pllCaseState } from "@/lib/algs/pll";
import { addAttempt, addTime, dropLastAttempt, dropNewestTime, isLastOfRound, lastAttempt, loadTrainer, N_TIMES_KEPT, newRound, openRound, parseTrainer, pickCase, recentMean, roundRedo, roundSolved, roundSummary, saveTrainer, selectedOf, timesKey, withRound, withRoundCases, withSelected } from "@/lib/algs/trainer";

describe("PLL cases", () => {
  it("match the pattern cubing.js gets from each inverted algorithm", async () => {
    const kpuzzle = await cube3x3x3.kpuzzle();
    const solved = kpuzzle.defaultPattern();
    expect(A_PLL_CASES).toHaveLength(21);
    for (const pll of A_PLL_CASES) {
      const data = solved.applyAlg(new Alg(pll.sAlg).invert()).patternData;
      expect(data.EDGES?.pieces, pll.sName).toEqual([...pll.aEdges, 4, 5, 6, 7, 8, 9, 10, 11]);
      expect(data.CORNERS?.pieces, pll.sName).toEqual([...pll.aCorners, 4, 5, 6, 7]);
      expect(data.EDGES?.orientation.every((n) => n === 0), pll.sName).toBe(true);
      expect(data.CORNERS?.orientation.every((n) => n === 0), pll.sName).toBe(true);
      expect(data.CENTERS, pll.sName).toEqual(solved.patternData.CENTERS);
    }
  });

  it("sets up states solved by U turns around the algorithm", async () => {
    const kpuzzle = await cube3x3x3.kpuzzle();
    const solved = kpuzzle.defaultPattern();
    const aU = ["", "U", "U2", "U'"];
    for (const pll of A_PLL_CASES) {
      for (const [nPre, nPost] of [[0, 0], [1, 3], [2, 1], [3, 2]] as const) {
        const state = pllCaseState(pll, nPre, nPost);
        const pattern = new KPattern(kpuzzle, { ...solved.patternData, EDGES: state.EDGES, CORNERS: state.CORNERS });
        const afterAlg = pattern.applyAlg(`${aU[(4 - nPre) % 4]} ${pll.sAlg}`);
        const bSolvable = aU.some((s) => afterAlg.applyAlg(s).isIdentical(solved));
        expect(bSolvable, `${pll.sName} ${nPre} ${nPost}`).toBe(true);
      }
    }
  });

  it("groups cases", () => {
    expect(Object.values(M_PLL_GROUPS).flat()).toEqual(expect.arrayContaining(A_PLL_NAMES));
    expect(M_PLL_GROUPS["Edges only"]).toEqual(["H", "Ua", "Ub", "Z"]);
  });
});

describe("trainer state", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("parses with defaults and keeps valid parts", () => {
    expect(parseTrainer(null)).toEqual({ sSet: "pll", aSelected: A_PLL_NAMES, mSelected: {}, bAuf: true, bWeighted: true, bOnce: false, mRounds: {}, mLog: {}, mTimes: {} });
    // State of the PLL-only version stays valid.
    expect(parseTrainer({ aSelected: ["T"], bAuf: false, bWeighted: "x", mTimes: { T: [1000] } })).toEqual({ sSet: "pll", aSelected: ["T"], mSelected: {}, bAuf: false, bWeighted: true, bOnce: false, mRounds: {}, mLog: {}, mTimes: { T: [1000] } });
    expect(parseTrainer({ sSet: "zbll", mSelected: { oll: ["OLL 1"] }, mTimes: { "oll:OLL 1": [900] } })).toMatchObject({ sSet: "zbll", mSelected: { oll: ["OLL 1"] }, mTimes: { "oll:OLL 1": [900] } });
    expect(parseTrainer({ sSet: "BAD SET", mSelected: "x" })).toMatchObject({ sSet: "pll", mSelected: {} });
  });

  it("deletes attempts one after the other, newest first, per set", () => {
    let state = parseTrainer({ mTimes: { T: [900] } });
    // Times from before the log cannot be put in order.
    expect(lastAttempt(state)).toBeNull();
    expect(dropLastAttempt(state)).toBe(state);
    state = addAttempt(state, "T", 1000);
    state = addAttempt(state, "Y", 2000);
    state = addAttempt(state, "T", 1100);
    state = addAttempt({ ...state, sSet: "oll" }, "OLL 1", 3000);
    expect(lastAttempt(state)).toEqual({ sCase: "OLL 1", nMs: 3000 });
    state = { ...state, sSet: "pll" };
    const aSeen: number[] = [];
    for (let last = lastAttempt(state); last; last = lastAttempt(state)) {
      aSeen.push(last.nMs);
      state = dropLastAttempt(state);
    }
    expect(aSeen).toEqual([1100, 2000, 1000]);
    expect(state.mTimes).toEqual({ T: [900], "oll:OLL 1": [3000] });
    for (let i = 0; i < N_TIMES_KEPT + 5; i++) state = addAttempt(state, "T", i);
    expect(state.mLog.pll).toHaveLength(N_TIMES_KEPT);
  });

  it("knows whether the last attempt belongs to the round", () => {
    const round = roundSolved({ aLeft: ["T", "Y"], aDone: [] }, "T", 1000);
    expect(isLastOfRound(round, { sCase: "T", nMs: 1000 })).toBe(true);
    expect(isLastOfRound(round, { sCase: "T", nMs: 1001 })).toBe(false);
    expect(isLastOfRound({ aLeft: ["T"], aDone: [] }, { sCase: "T", nMs: 1000 })).toBe(false);
    expect(isLastOfRound(null, { sCase: "T", nMs: 1000 })).toBe(false);
  });

  it("adds times newest first and means the recent ones", () => {
    let state = parseTrainer({});
    for (let i = 0; i < N_TIMES_KEPT + 5; i++) state = addTime(state, "T", 1000 + i);
    expect(state.mTimes.T).toHaveLength(N_TIMES_KEPT);
    expect(state.mTimes.T?.[0]).toBe(1000 + N_TIMES_KEPT + 4);
    expect(recentMean(undefined)).toBeNull();
    expect(recentMean([])).toBeNull();
    expect(recentMean([2000, 1000])).toBe(1500);
    expect(recentMean(Array.from({ length: 20 }, (_, i) => (i < 12 ? 1000 : 9000)))).toBe(1000);
  });

  it("picks cases uniformly or weighted, never the same twice in a row", () => {
    const base = parseTrainer({ bWeighted: false });
    expect(pickCase(base, "pll", ["T", "Y"], "T", () => 0.99)).toBe("Y");
    expect(pickCase(base, "pll", ["T", "Y"], null, () => 0)).toBe("T");
    expect(pickCase(base, "pll", ["T"], "T")).toBe("T");
    expect(pickCase(base, "pll", [], null)).toBeNull();

    const weighted = { ...base, bWeighted: true, mTimes: { T: [1000], Y: [3000] } };
    // Weights 1 : 9 (squared means): 0.05 falls on T, 0.5 on Y.
    expect(pickCase(weighted, "pll", ["T", "Y"], null, () => 0.05)).toBe("T");
    expect(pickCase(weighted, "pll", ["T", "Y"], null, () => 0.5)).toBe("Y");
    expect(pickCase(weighted, "pll", ["T", "Y"], null, () => 1)).toBe("Y");
    // An untried case counts as the slowest: weights 1 : 4 : 4.
    const untried = { ...weighted, mTimes: { T: [1000], Y: [2000] } };
    expect(pickCase(untried, "pll", ["T", "Y", "Z"], null, () => 0.9)).toBe("Z");
    expect(pickCase(untried, "pll", ["T", "Y", "Z"], null, () => 0.3)).toBe("Y");
    // Other sets keep their times under "set:name".
    const oll = { ...weighted, mTimes: { "oll:A": [1000], "oll:B": [3000] } };
    expect(pickCase(oll, "oll", ["A", "B"], null, () => 0.05)).toBe("A");
  });

  it("keeps the chosen cases per set", () => {
    const aCases = [
      { sName: "A", sGroup: "g1" },
      { sName: "B", sGroup: "g1" },
      { sName: "C", sGroup: "g2" },
    ];
    const big = Array.from({ length: 70 }, (_, i) => ({ sName: `Z${i}`, sGroup: i < 12 ? "first" : "rest" }));
    const state = parseTrainer({});
    expect(selectedOf(state, "oll", aCases)).toEqual(["A", "B", "C"]);
    expect(selectedOf(state, "zbll", big)).toHaveLength(12);
    expect(selectedOf(state, "zbll", [])).toEqual([]);
    const chosen = withSelected(state, "oll", ["C", "gone"]);
    expect(selectedOf(chosen, "oll", aCases)).toEqual(["C"]);
    // Only renamed cases left: the default again; "None" stays empty.
    expect(selectedOf(withSelected(state, "oll", ["gone"]), "oll", aCases)).toEqual(["A", "B", "C"]);
    expect(selectedOf(withSelected(state, "oll", []), "oll", aCases)).toEqual([]);
    expect(selectedOf(withSelected(state, "pll", ["T"]), "pll", [{ sName: "T", sGroup: "x" }])).toEqual(["T"]);
    expect(withSelected(state, "pll", ["T"]).aSelected).toEqual(["T"]);
    expect(timesKey("pll", "T")).toBe("T");
    expect(timesKey("zbll", "T 1.2")).toBe("zbll:T 1.2");
  });

  it("goes through each case once, with redo later and a summary", () => {
    const round = newRound(["A", "B", "C"], () => 0);
    expect([...round.aLeft].sort()).toEqual(["A", "B", "C"]);
    expect(round.aLeft).toEqual(["B", "C", "A"]);
    let state = withRound(parseTrainer({ bOnce: true }), "oll", round);
    expect(openRound(state, "oll", ["A", "B", "C"])).toEqual(round);
    expect(openRound(state, "pll", ["A", "B", "C"])).toBeNull();

    let r = roundSolved(round, "B", 3000);
    expect(roundSolved(r, "gone", 1)).toBe(r);
    r = roundSolved(r, "C", 1000);
    expect(r).toEqual({ aLeft: ["A"], aDone: [{ s: "B", n: 3000 }, { s: "C", n: 1000 }] });
    // Redo later: C goes back behind A.
    r = roundRedo(r);
    expect(r).toEqual({ aLeft: ["A", "C"], aDone: [{ s: "B", n: 3000 }] });
    expect(roundRedo({ aLeft: ["A"], aDone: [] })).toEqual({ aLeft: ["A"], aDone: [] });
    r = roundSolved(roundSolved(r, "A", 2000), "C", 500);
    expect(r.aLeft).toEqual([]);
    expect(roundSummary(r).map((x) => x.s)).toEqual(["B", "A", "C"]);
    // A finished round is not continued; storing null drops it.
    state = withRound(state, "oll", r);
    expect(openRound(state, "oll", ["A", "B", "C"])).toBeNull();
    expect(withRound(state, "oll", null).mRounds).toEqual({});
    // Kept through a save; bad rounds are dropped.
    expect(parseTrainer(JSON.parse(JSON.stringify(state))).mRounds.oll).toEqual(r);
    expect(parseTrainer({ mRounds: { oll: { aLeft: "x" } } }).mRounds).toEqual({});
  });

  it("deletes the newest time of a case", () => {
    const state = addTime(addTime(parseTrainer({}), "T", 1000), "T", 2000);
    expect(dropNewestTime(state, "T").mTimes.T).toEqual([1000]);
    expect(dropNewestTime(dropNewestTime(state, "T"), "T").mTimes).toEqual({});
    expect(dropNewestTime(state, "Y")).toBe(state);
  });

  it("loads and saves through localStorage and survives broken storage", () => {
    const m = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (s: string) => m.get(s) ?? null, setItem: (s: string, v: string) => m.set(s, v) });
    expect(loadTrainer().aSelected).toEqual(A_PLL_NAMES);
    saveTrainer({ ...parseTrainer({}), aSelected: ["Ua"] });
    expect(loadTrainer().aSelected).toEqual(["Ua"]);

    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.stubGlobal("localStorage", {
      getItem: () => "{broken",
      setItem: () => {
        throw new Error("full");
      },
    });
    expect(loadTrainer().bAuf).toBe(true);
    saveTrainer(parseTrainer({}));
    expect(console.warn).toHaveBeenCalledTimes(2);
  });
});

describe("a running round follows the chosen cases", () => {
  const state = withRound(parseTrainer({ bOnce: true }), "oll", { aLeft: ["C", "D"], aDone: [{ s: "A", n: 900 }, { s: "B", n: 800 }] });

  it("leaves out cases no longer chosen, and has them back as they were when chosen again", () => {
    expect(openRound(state, "oll", ["A", "D"])).toEqual({ aLeft: ["D"], aDone: [{ s: "A", n: 900 }] });
    // Nothing left to come: a new round starts.
    expect(openRound(state, "oll", ["A", "B"])).toBeNull();
    const back = withRoundCases(state, "oll", ["B", "C"]);
    expect(openRound(back, "oll", ["A", "B", "C", "D"])).toEqual(state.mRounds.oll);
  });

  it("takes in newly chosen cases at a random place", () => {
    expect(withRoundCases(state, "oll", ["E"], () => 0).mRounds.oll?.aLeft).toEqual(["E", "C", "D"]);
    expect(withRoundCases(state, "oll", ["E"], () => 0.99).mRounds.oll?.aLeft).toEqual(["C", "D", "E"]);
    expect(withRoundCases(state, "pll", ["E"])).toBe(state);
  });
});
