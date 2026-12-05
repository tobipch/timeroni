import { writeFileSync } from "node:fs";
import { encodeState, uState } from "@/lib/algs/cube";
import { applyFaceTurn, permutationParity, solvedState, type CubeState } from "@/lib/scramble/subsets";
import { solvedPyraminx, turnVertex, type PyraminxState } from "@/lib/scramble/pyraminx";
import { A_UD, classKey, cornersOnly, llStates, permutations, twists4 } from "./classes";
import { make2x2Solver, makeSearcher, moveName, type Searcher } from "./search3";

/*
 * Generates algorithms for the Alg Trainer sets (own search, see search3.ts):
 *   npx tsx scripts/gen-algs/gen.ts <zbll|coll|cmll|cll|eg1|eg2|l4e> [part] [parts]
 * Output: JSON lines { sKey, sState, sAlg } in $ALG_OUT (default /tmp/alg-out); write.ts turns them into
 * lib/algs/data/*.ts.
 */

const S_OUT = process.env.ALG_OUT ?? "/tmp/alg-out";
const A_TARGETS = [0, 1, 2, 3].map(uState);

/** Ergonomics: R and U first, then F, D, L, B; half turns a little dearer, regrips cost. */
const A_FACE_COST = [1, 1, 1.5, 1.6, 1.7, 2.4];
function score(aMoves: readonly number[]): number {
  let n = 0;
  for (const m of aMoves) n += (A_FACE_COST[Math.floor(m / 3)] as number) + (m % 3 === 1 ? 0.15 : 0);
  for (let i = 1; i < aMoves.length; i++) if (Math.floor((aMoves[i] as number) / 3) !== Math.floor((aMoves[i - 1] as number) / 3) && (aMoves[i] as number) >= 6) n += 0.2;
  return n;
}

/** Best solution; a leading U turn becomes part of the case (it is the pre-AUF). */
function pick(state: CubeState, aSolutions: number[][]): { state: CubeState; aMoves: number[] } | null {
  const effective = (a: number[]) => (a[0] !== undefined && a[0] < 3 ? a.slice(1) : a);
  const best = aSolutions.slice().sort((a, b) => effective(a).length - effective(b).length || score(effective(a)) - score(effective(b)))[0];
  if (!best) return null;
  if ((best[0] as number) < 3)
    return {
      state: applyFaceTurn(state, "U", (best[0] as number) + 1),
      aMoves: best.slice(1),
    };
  return { state, aMoves: best };
}

/** Move groups by preference (faces U R F D L B = 0..5) and the penalty in moves for using one. */
const A_GENS: readonly { aFaces: number[]; nPenalty: number }[] = [
  { aFaces: [0, 1], nPenalty: 0 },
  { aFaces: [0, 1, 3], nPenalty: 1 },
  { aFaces: [0, 1, 2], nPenalty: 1 },
  { aFaces: [0, 1, 4], nPenalty: 1.5 },
  { aFaces: [0, 1, 2, 3], nPenalty: 2.5 },
  { aFaces: [0, 1, 3, 4], nPenalty: 3 },
  { aFaces: [0, 1, 2, 4], nPenalty: 3 },
  { aFaces: [0, 1, 2, 3, 4, 5], nPenalty: 4.5 },
];

/** A nice algorithm: the best over the move groups (length + group penalty, then ergonomics). */
function niceSolve(searcher: Searcher, state: CubeState): { state: CubeState; aMoves: number[] } {
  let best: { state: CubeState; aMoves: number[]; nScore: number } | null = null;
  for (const gen of A_GENS) {
    // Only search as deep as could still win (one more for a leading U, which is free).
    const nMax = best ? Math.ceil(best.nScore - gen.nPenalty) : 19;
    if (nMax < 1) continue;
    const found = pick(state, searcher.solve(state, 40, Math.min(19, nMax), gen.aFaces));
    if (!found) continue;
    const nScore = found.aMoves.length + gen.nPenalty + score(found.aMoves) / 100;
    if (!best || nScore < best.nScore) best = { ...found, nScore };
  }
  if (!best) throw new Error("no solution");
  return best;
}

function classes<T>(aStates: T[], key: (s: T) => string): T[] {
  const seen = new Set<string>();
  return aStates.filter((s) => {
    const sKey = key(s);
    if (seen.has(sKey)) return false;
    seen.add(sKey);
    return true;
  });
}

const bCornersOriented = (s: CubeState) => s.CORNERS.orientation.every((n) => n === 0);
const bCornersSolved = (s: CubeState) => bCornersOriented(s) && A_TARGETS.some((t) => t.CORNERS.pieces.every((n, i) => n === s.CORNERS.pieces[i]));

/** Edges solved; an odd corner permutation swaps UF and UB (the set ignores them). */
function withEdges(corners: CubeState): CubeState {
  const edges = solvedState().EDGES;
  if (permutationParity(corners.CORNERS.pieces) === 1) edges.pieces = [2, 1, 0, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  return { EDGES: edges, CORNERS: corners.CORNERS };
}

const [sSet = "zbll", sPart = "0", sParts = "1"] = process.argv.slice(2);
const nPart = Number(sPart);
const nParts = Number(sParts);
const lines: string[] = [];
const emit = (sKey: string, sState: string, sAlg: string) => lines.push(JSON.stringify({ sKey, sState, sAlg }));
const mine = (i: number) => i % nParts === nPart;
const log = (s: string) => console.error(`${new Date().toISOString().slice(11, 19)} ${sSet} ${s}`);

function run3x3(searcher: Searcher, aCases: CubeState[], key: (s: CubeState) => string) {
  aCases.forEach((s, i) => {
    if (!mine(i)) return;
    const t0 = Date.now();
    const best = niceSolve(searcher, s);
    emit(key(s), encodeState(best.state), best.aMoves.map(moveName).join(" "));
    log(`${i}/${aCases.length} ${best.aMoves.length} moves ${Date.now() - t0} ms`);
  });
}

// ---------- Pyraminx L4E ----------

function pyraKey(s: PyraminxState): string {
  return s.EDGES.pieces.join("") + s.EDGES.orientation.join("") + s.CORNERS.orientation.join("");
}
function composePyra(x: PyraminxState, y: PyraminxState): PyraminxState {
  const orbit = (a: PyraminxState["EDGES"], b: PyraminxState["EDGES"], nMod: number) => ({
    pieces: b.pieces.map((n) => a.pieces[n] as number),
    orientation: b.pieces.map((n, i) => ((a.orientation[n] as number) + (b.orientation[i] as number)) % nMod),
  });
  return {
    EDGES: orbit(x.EDGES, y.EDGES, 2),
    CORNERS: orbit(x.CORNERS, y.CORNERS, 3),
    CORNERS2: x.CORNERS2,
  };
}
const A_PYRA_NAMES = ["U", "U'", "B", "B'", "R", "R'", "L", "L'"];
const A_PYRA_COST = [1, 1, 1.6, 1.6, 1, 1, 1.1, 1.1];

function runL4e() {
  const aU = [0, 1, 2].map((k) => turnVertex(solvedPyraminx(), 0, k));
  const dist = new Map<string, number>();
  let aFrontier = aU;
  aU.forEach((g) => dist.set(pyraKey(g), 0));
  for (let d = 1; aFrontier.length > 0; d++) {
    const aNext: PyraminxState[] = [];
    for (const s of aFrontier) {
      for (let m = 0; m < 8; m++) {
        const t = turnVertex(s, Math.floor(m / 2), m % 2 === 0 ? 1 : 2);
        const sKey = pyraKey(t);
        if (dist.has(sKey)) continue;
        dist.set(sKey, d);
        aNext.push(t);
      }
    }
    aFrontier = aNext;
  }
  log(`${dist.size} states`);
  const solveAll = (s: PyraminxState): number[][] => {
    const aOut: number[][] = [];
    const walk = (cur: PyraminxState, aPath: number[], nLastVertex: number) => {
      const d = dist.get(pyraKey(cur)) as number;
      if (d === 0) {
        aOut.push(aPath.slice());
        return;
      }
      for (let m = 0; m < 8; m++) {
        if (Math.floor(m / 2) === nLastVertex) continue;
        const t = turnVertex(cur, Math.floor(m / 2), m % 2 === 0 ? 1 : 2);
        if (dist.get(pyraKey(t)) !== d - 1) continue;
        aPath.push(m);
        walk(t, aPath, Math.floor(m / 2));
        aPath.pop();
      }
    };
    walk(s, [], -1);
    return aOut;
  };
  // Last four edges: centers and the two back bottom edges solved; three top edges + the front one free.
  const aSlots = [0, 1, 5, 2];
  const aStates: PyraminxState[] = [];
  for (const p of permutations(4)) {
    const pieces = [0, 1, 2, 3, 4, 5];
    aSlots.forEach((nSlot, i) => (pieces[nSlot] = aSlots[p[i] as number] as number));
    if (permutationParity(pieces) === 1) continue;
    for (let f = 0; f < 8; f++) {
      const orientation = [0, 0, 0, 0, 0, 0];
      const aFlips = [f & 1, (f >> 1) & 1, (f >> 2) & 1];
      aFlips.push(((aFlips[0] as number) + (aFlips[1] as number) + (aFlips[2] as number)) % 2);
      aSlots.forEach((nSlot, i) => (orientation[nSlot] = aFlips[i] as number));
      aStates.push({ ...solvedPyraminx(), EDGES: { pieces, orientation } });
    }
  }
  // Seen from another side of the top: U^a . state . U^-a (the top turned before and after).
  const conj = (s: PyraminxState) => [0, 1, 2].map((a) => composePyra(composePyra(aU[a] as PyraminxState, s), aU[(3 - a) % 3] as PyraminxState));
  const key = (s: PyraminxState) => conj(s).map(pyraKey).sort()[0] as string;
  const aCases = classes(aStates, key).filter((s) => dist.get(pyraKey(s)) !== 0);
  const pyraScore = (a: number[]) => a.reduce((n, m) => n + (A_PYRA_COST[m] as number), 0);
  for (const s of aCases) {
    let best: { s: PyraminxState; a: number[] } | null = null;
    for (const member of conj(s)) {
      for (const a of solveAll(member)) {
        if (!best || a.length < best.a.length || (a.length === best.a.length && pyraScore(a) < pyraScore(best.a))) best = { s: member, a };
      }
    }
    if (!best) throw new Error("no L4E solution");
    emit(key(s), pyraKey(best.s), best.a.map((m) => A_PYRA_NAMES[m]).join(" "));
    log(`${best.a.length} moves`);
  }
}

if (sSet === "zbll") {
  const searcher = makeSearcher({
    aEdgeGroups: [
      [0, 1, 2, 3, 8, 9],
      [4, 5, 6, 7, 10, 11],
    ],
    aTargets: A_TARGETS,
    sName: "ll",
  });
  const aCases = classes(llStates(true), (s) => classKey(s)).filter((s) => !bCornersOriented(s));
  run3x3(searcher, aCases, (s) => classKey(s));
} else if (sSet === "coll") {
  // Corners solved, edges oriented in any order (an EPLL is left), first two layers kept.
  const aTargets = A_TARGETS.flatMap((t) =>
    permutations(4).map((p) => ({
      EDGES: {
        pieces: [...p, 4, 5, 6, 7, 8, 9, 10, 11],
        orientation: solvedState().EDGES.orientation,
      },
      CORNERS: t.CORNERS,
    })),
  );
  const searcher = makeSearcher({
    aEdgeGroups: [
      [0, 1, 2, 3, 8, 9],
      [4, 5, 6, 7, 10, 11],
    ],
    aTargets,
    sName: "coll",
    aTableNames: ["coll-e0", "ll-e1"],
  });
  const aCases = classes(llStates(true), (s) => classKey(s, cornersOnly))
    .filter((s) => !bCornersOriented(s))
    .map(withEdges);
  run3x3(searcher, aCases, (s) => classKey(s, cornersOnly));
} else if (sSet === "cmll") {
  // Roux: corners solved, both blocks kept (DR, DL, FR, FL, BR, BL); the M slice and top edges are free.
  const searcher = makeSearcher({
    aEdgeGroups: [[5, 7, 8, 9, 10, 11]],
    aTargets: A_TARGETS,
    sName: "cmll",
  });
  const aCases = classes(llStates(true), (s) => classKey(s, cornersOnly))
    .filter((s) => !bCornersSolved(s))
    .map(withEdges);
  run3x3(searcher, aCases, (s) => classKey(s, cornersOnly));
} else if (sSet === "cll" || sSet === "eg1" || sSet === "eg2") {
  const solver = make2x2Solver(A_TARGETS);
  const aBottom = sSet === "cll" ? [4, 5, 6, 7] : sSet === "eg1" ? [5, 4, 6, 7] : [4, 7, 6, 5];
  const aStates: CubeState[] = [];
  for (const cp of permutations(4)) {
    for (const co of twists4()) {
      const s = solvedState();
      s.CORNERS.pieces = [...cp, ...aBottom];
      s.CORNERS.orientation = [...co, 0, 0, 0, 0];
      aStates.push(s);
    }
  }
  const key = (s: CubeState) => classKey(s, cornersOnly, A_UD, A_UD);
  const aCases = classes(aStates, key).filter((s) => (sSet === "cll" ? !bCornersSolved(s) : !bCornersOriented(s)));
  aCases.forEach((s, i) => {
    const found = pick(s, solver.solve(s));
    if (!found) throw new Error("no 2x2 solution");
    emit(key(s), encodeState(found.state), found.aMoves.map(moveName).join(" "));
    log(`${i}/${aCases.length} ${found.aMoves.length} moves`);
  });
} else if (sSet === "l4e") {
  runL4e();
}
writeFileSync(`${S_OUT}/${sSet}-${nPart}.jsonl`, lines.join("\n") + "\n");
