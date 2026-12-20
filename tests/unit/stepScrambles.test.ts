import { describe, expect, it } from "vitest";
import { applySkewbAlg, solvedSkewb } from "@/lib/scramble/skewb";
import { solvedPyraminx, turnVertex, type PyraminxState } from "@/lib/scramble/pyraminx";
import { scramble2x2 } from "@/lib/scramble/solve2x2";
import { applyFaceTurn, solvedState, type CubeState } from "@/lib/scramble/subsets";
import { crossDistance, crossStepState, layerDistance, layerStepCorners, M_STEP_COLOURS } from "@/lib/scramble/stepCubes";
import { N_BOTTOM_FACE, vDistance, vStepState } from "@/lib/scramble/stepPyraminx";
import { A_CENTER_PAIRS, centersDistance, centersStepScramble, N_SKEWB_WHITE, searchedStepScramble, skewbDistance, skewbStepAlg } from "@/lib/scramble/stepSearch";
import { defaultStepSpec, describeStepSpec, normalizeStepSpec, stepMaxMoves, stepSpecSchema, type StepColours } from "@/lib/scramble/stepSpec";
import { parseScrambleKey, scrambleKey } from "@/lib/scramble/scrambleTypes";
import { crossDistances, layerDistances, parseMoves, stepIndex, type ColourId, type LayerVariant } from "@/lib/solver/firstSteps";

/** A seeded generator (mulberry32), so failures can be repeated. */
function seeded(nSeed: number): () => number {
  let n = nSeed;
  return () => {
    n = (n + 0x6d2b79f5) | 0;
    let t = Math.imul(n ^ (n >>> 15), 1 | n);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const A_ALL_COLOURS: readonly ColourId[] = ["white", "yellow", "green", "blue", "red", "orange"];
const A_FACES = ["U", "D", "F", "B", "R", "L"];

function randomMoves(nLength: number, rand: () => number): string {
  return Array.from({ length: nLength }, () => `${A_FACES[Math.floor(rand() * 6)]}${["", "2", "'"][Math.floor(rand() * 3)]}`).join(" ");
}
function applyScramble(sScramble: string, start: CubeState = solvedState()): CubeState {
  return (parseMoves(sScramble) ?? []).reduce((s, [face, k]) => applyFaceTurn(s, face, k), start);
}
const best = (a: readonly number[]) => Math.min(...a);

describe("3x3 cross / 2x2 layer distances", { timeout: 60_000 }, () => {
  it("state-based colour mapping agrees with the move-based table lookup", () => {
    const rand = seeded(1);
    for (let i = 0; i < 40; i++) {
      const sScramble = randomMoves(25, rand);
      const state = applyScramble(sScramble);
      const aMoves = parseMoves(sScramble) ?? [];
      for (const colour of A_ALL_COLOURS) {
        expect(crossDistance(state, colour)).toBe(crossDistances()[stepIndex(aMoves, "cross", colour)]);
        expect(layerDistance(state, colour, ["cll", "eg1"])).toBe(layerDistances(["cll", "eg1"])[stepIndex(aMoves, "layer", colour)]);
      }
    }
  });

  it("the solved cube has every cross and CLL layer at 0, one turn of the opposite face keeps it", () => {
    const state = applyScramble("U");
    expect(crossDistance(state, "yellow")).toBe(0);
    expect(crossDistance(state, "white")).toBe(1);
    expect(layerDistance(state, "yellow", ["cll"])).toBe(0);
    // An adjacent swap is an EG1 layer, not a CLL one.
    expect(layerDistance(applyScramble("R U R' U' R' F R2 U' R' U' R U R' F'"), "white", ["eg1"])).toBe(0);
  });

  it("cross states need exactly the chosen count (best of the allowed colours), up to the top count", () => {
    const rand = seeded(2);
    for (const colours of ["one", "pair", "cn"] as StepColours[]) {
      for (let n = 1; n <= stepMaxMoves("333", ["cross"], colours); n++) {
        const state = crossStepState(colours, n, rand);
        expect(state, `${colours} ${n}`).not.toBeNull();
        expect(best(M_STEP_COLOURS[colours].map((c) => crossDistance(state as CubeState, c)))).toBe(n);
      }
    }
  });

  it("2x2 layer scrambles need exactly the chosen count for every offered choice", () => {
    const rand = seeded(3);
    const aAll: LayerVariant[] = ["cll", "eg1", "eg2", "tcll"];
    const aSets = Array.from({ length: 15 }, (_, m) => aAll.filter((_, i) => (m + 1) & (1 << i)));
    for (const aVariants of aSets) {
      for (const colours of ["one", "pair", "cn"] as StepColours[]) {
        for (let n = 1; n <= stepMaxMoves("222", aVariants, colours); n++) {
          const corners = layerStepCorners(aVariants, colours, n, rand);
          expect(corners, `${aVariants.join("+")} ${colours} ${n}`).not.toBeNull();
          // The scramble (R U F, normalised by a rotation) reaches a state with the same layer count.
          const state = applyScramble(scramble2x2(corners as CubeState["CORNERS"], rand));
          expect(best(M_STEP_COLOURS[colours].map((c) => layerDistance(state, c, aVariants))), `${aVariants.join("+")} ${colours} ${n}`).toBe(n);
        }
      }
    }
  });

  it("the offered 2x2 top counts exist (exact table maxima)", () => {
    for (const aVariants of [["cll"], ["eg1"], ["eg2"], ["tcll"], ["cll", "eg2"], ["eg2", "tcll"], ["cll", "eg1", "eg2"]] as LayerVariant[][]) {
      const nMax = layerDistances(aVariants).reduce((n, d) => (d === 255 ? n : Math.max(n, d)), 0);
      expect(stepMaxMoves("222", aVariants, "one")).toBe(nMax);
    }
  });
});

/** Independent Pyraminx check: plain depth-first search on the model, tips ignored. */
function bVDone(state: PyraminxState): boolean {
  const aVertices = [1, 2, 3];
  const aEdges = [2, 3, 4];
  if (!aVertices.every((v) => state.CORNERS.orientation[v] === 0)) return false;
  return aEdges.filter((e) => state.EDGES.pieces[e] === e && state.EDGES.orientation[e] === 0).length >= 2;
}
function vByDfs(state: PyraminxState, nMax: number): number {
  const within = (s: PyraminxState, n: number, nLast: number): boolean =>
    bVDone(s) || (n > 0 && [0, 1, 2, 3].some((v) => v !== nLast && [1, 2].some((k) => within(turnVertex(s, v, k), n - 1, v))));
  for (let n = 0; n <= nMax; n++) if (within(state, n, -1)) return n;
  return -1;
}

describe("Pyraminx V", { timeout: 60_000 }, () => {
  it("V states need exactly the chosen count; the yellow face's count is checked by a plain search", () => {
    const rand = seeded(4);
    for (let n = 1; n <= stepMaxMoves("pyram", ["v"], "one"); n++) {
      const state = vStepState(false, n, rand);
      expect(state).not.toBeNull();
      expect(vDistance(state as PyraminxState, N_BOTTOM_FACE)).toBe(n);
      if (n <= 5) expect(vByDfs(state as PyraminxState, n)).toBe(n);
      const any = vStepState(true, n, rand);
      expect(any).not.toBeNull();
      expect(best([0, 1, 2, 3].map((f) => vDistance(any as PyraminxState, f)))).toBe(n);
    }
    expect(vDistance(solvedPyraminx(), N_BOTTOM_FACE)).toBe(0);
  });
});

describe("Skewb and 4x4x4 (worker searches)", { timeout: 60_000 }, () => {
  it("Skewb layer / face moves reach states that need exactly the count", () => {
    const rand = seeded(5);
    const aCases: [number[], "layer" | "face", number][] = [
      [[N_SKEWB_WHITE], "layer", 1],
      [[N_SKEWB_WHITE], "layer", 7],
      [[N_SKEWB_WHITE, N_SKEWB_WHITE + 1], "layer", 7],
      [[N_SKEWB_WHITE], "face", 6],
      [[0, 1, 2, 3, 4, 5], "layer", 6],
      [[0, 1, 2, 3, 4, 5], "face", 4],
    ];
    for (const [aColours, step, n] of aCases) {
      const state = applySkewbAlg(solvedSkewb(), skewbStepAlg(aColours, step, n, rand).split(" "));
      expect(skewbDistance(state, aColours, step), `${aColours.join()} ${step} ${n}`).toBe(n);
    }
  });

  it("4x4x4 scrambles end with first two centers in exactly the count", () => {
    const rand = seeded(6);
    for (const [aPairs, n] of [
      [[0], 1],
      [[0], 7],
      [A_CENTER_PAIRS, 6],
    ] as [number[], number][]) {
      const sScramble = centersStepScramble(aPairs, n, rand);
      expect(centersDistance(sScramble.split(" "), aPairs)).toBe(n);
    }
  });

  it("the worker dispatch reads the queue key", () => {
    const rand = seeded(7);
    const sKey = scrambleKey("444", "steps444", undefined, { ...defaultStepSpec, "444": { aSteps: ["f2c"], colours: "pair", aMoves: [2] } });
    expect(centersDistance(searchedStepScramble(sKey, rand).split(" "), [0])).toBe(2);
    const sSkewb = scrambleKey("skewb", "stepsskb", undefined, { ...defaultStepSpec, skewb: { aSteps: ["face"], colours: "one", aMoves: [3] } });
    expect(skewbDistance(applySkewbAlg(solvedSkewb(), searchedStepScramble(sSkewb, rand).split(" ")), [N_SKEWB_WHITE], "face")).toBe(3);
    expect(() => searchedStepScramble("333:steps333:x", rand)).toThrow();
  });
});

describe("step choices", () => {
  it("normalises steps, colours and counts per puzzle", () => {
    expect(normalizeStepSpec("333", { aSteps: ["cross", "layer"], colours: "one", aMoves: [9, 3, 3, 8] })).toEqual({ aSteps: ["cross"], colours: "one", aMoves: [3, 8] });
    expect(normalizeStepSpec("333", { aSteps: [], colours: "cn", aMoves: [8] })).toEqual({ aSteps: ["cross"], colours: "cn", aMoves: [4] });
    expect(normalizeStepSpec("222", { aSteps: ["eg2", "cll", "nope"], colours: "pair", aMoves: [7] }).aSteps).toEqual(["eg2", "cll"]);
    expect(normalizeStepSpec("444", { aSteps: ["f2c"], colours: "one", aMoves: [7] }).colours).toBe("pair");
    expect(normalizeStepSpec("skewb", { aSteps: ["face"], colours: "one", aMoves: [7] }).aMoves).toEqual([3]);
    expect(stepSpecSchema.parse(undefined)).toEqual(defaultStepSpec);
    expect(stepSpecSchema.parse({ ...defaultStepSpec, pyram: { aSteps: ["v"], colours: "pair" } }).pyram).toEqual(defaultStepSpec.pyram);
  });

  it("the queue key carries the choices and parses back", () => {
    const spec = { ...defaultStepSpec, "222": { aSteps: ["cll", "eg1"], colours: "cn" as const, aMoves: [2, 5] } };
    const sKey = scrambleKey("222", "steps222", undefined, spec);
    const parsed = parseScrambleKey(sKey);
    expect(parsed.sType).toBe("steps222");
    expect(parsed.type).toEqual({ kind: "steps", id: "steps222", puzzle: "222", spec: spec["222"] });
    expect(scrambleKey("222", "steps222")).toBe(`222:steps222:${encodeURIComponent(JSON.stringify(defaultStepSpec["222"]))}`);
    // A broken key falls back to the defaults.
    expect(parseScrambleKey("pyram:stepspyr:%7Bbroken").type).toEqual({ kind: "steps", id: "stepspyr", puzzle: "pyram", spec: defaultStepSpec.pyram });
    // OH uses the 3x3 types.
    expect(parseScrambleKey(scrambleKey("333oh", "steps333")).type?.kind).toBe("steps");
    expect(describeStepSpec("222", spec["222"])).toBe("CLL layer or EG1 layer, any colour, 2 or 5 moves");
    expect(describeStepSpec("333", defaultStepSpec["333"])).toBe("Cross, white, 4 moves");
    expect(describeStepSpec("pyram", { aSteps: ["v"], colours: "one", aMoves: [1] })).toBe("V, yellow (bottom), 1 move");
  });
});
