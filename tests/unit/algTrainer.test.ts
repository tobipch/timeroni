import { Alg } from "cubing/alg";
import { KPattern } from "cubing/kpuzzle";
import { cube3x3x3 } from "cubing/puzzles";
import { afterEach, describe, expect, it, vi } from "vitest";
import { A_PLL_CASES, A_PLL_NAMES, getPllCase, M_PLL_GROUPS, pllCaseState, pllStickers, type PllCase } from "@/lib/algs/pll";
import { addTime, loadTrainer, N_TIMES_KEPT, parseTrainer, pickCase, recentMean, saveTrainer, selectedOf, timesKey, withSelected } from "@/lib/algs/trainer";

const caseOf = (sName: string) => getPllCase(sName) as PllCase;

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

  it("groups cases and draws the side stickers", () => {
    expect(Object.values(M_PLL_GROUPS).flat()).toEqual(expect.arrayContaining(A_PLL_NAMES));
    expect(M_PLL_GROUPS["Edges only"]).toEqual(["H", "Ua", "Ub", "Z"]);
    expect(pllStickers(caseOf("H"))).toEqual({ B: [2, 0, 2], R: [1, 3, 1], F: [0, 2, 0], L: [3, 1, 3] });
    expect(pllStickers(caseOf("Ub")).F).toEqual([0, 3, 0]);
    for (const pll of A_PLL_CASES) {
      const s = pllStickers(pll);
      const aAll = [...s.B, ...s.R, ...s.F, ...s.L];
      for (const nColour of [0, 1, 2, 3]) expect(aAll.filter((n) => n === nColour), pll.sName).toHaveLength(3);
    }
    expect(getPllCase("X")).toBeUndefined();
  });
});

describe("trainer state", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("parses with defaults and keeps valid parts", () => {
    expect(parseTrainer(null)).toEqual({ sSet: "pll", aSelected: A_PLL_NAMES, mSelected: {}, bAuf: true, bWeighted: true, mTimes: {} });
    // State of the PLL-only version stays valid.
    expect(parseTrainer({ aSelected: ["T"], bAuf: false, bWeighted: "x", mTimes: { T: [1000] } })).toEqual({ sSet: "pll", aSelected: ["T"], mSelected: {}, bAuf: false, bWeighted: true, mTimes: { T: [1000] } });
    expect(parseTrainer({ sSet: "zbll", mSelected: { oll: ["OLL 1"] }, mTimes: { "oll:OLL 1": [900] } })).toMatchObject({ sSet: "zbll", mSelected: { oll: ["OLL 1"] }, mTimes: { "oll:OLL 1": [900] } });
    expect(parseTrainer({ sSet: "BAD SET", mSelected: "x" })).toMatchObject({ sSet: "pll", mSelected: {} });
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
    expect(selectedOf(withSelected(state, "pll", ["T"]), "pll", [{ sName: "T", sGroup: "x" }])).toEqual(["T"]);
    expect(withSelected(state, "pll", ["T"]).aSelected).toEqual(["T"]);
    expect(timesKey("pll", "T")).toBe("T");
    expect(timesKey("zbll", "T 1.2")).toBe("zbll:T 1.2");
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
