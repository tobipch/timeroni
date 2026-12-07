import { describe, expect, it } from "vitest";
import { countBldStates, countOrbitStates, defaultBldSpec, randomBldState, type BldPieceSpec, type BldSpec } from "@/lib/scramble/bldScrambles";
import { permutationParity, type OrbitState } from "@/lib/scramble/subsets";
import { seededRandom } from "./support/syncSamples";

const spec = (patch: { corners?: Partial<BldPieceSpec>; edges?: Partial<BldPieceSpec>; parity?: BldSpec["parity"] }): BldSpec => ({
  corners: { ...defaultBldSpec.corners, ...patch.corners },
  edges: { ...defaultBldSpec.edges, ...patch.edges },
  parity: patch.parity ?? "any",
});

/** Test oracle: the quantities the spec talks about, read from an orbit. */
function describeOrbit(orbit: OrbitState, nBuffer: number): { buffer: "ok" | "twisted" | "moved"; nFlips: number; nCycles: number; nCodes: number; nParity: number } {
  const n = orbit.pieces.length;
  const seen = new Array<boolean>(n).fill(false);
  let nFlips = 0;
  let nExtra = 0;
  let nCodes = 0;
  let nParity = 0;
  let buffer: "ok" | "twisted" | "moved" = "ok";
  for (let i = 0; i < n; i++) {
    if (seen[i]) continue;
    const aCycle: number[] = [];
    for (let j = i; !seen[j]; j = orbit.pieces.indexOf(j)) {
      seen[j] = true;
      aCycle.push(j);
    }
    const bHasBuffer = aCycle.includes(nBuffer);
    if (aCycle.length === 1) {
      const bTwisted = orbit.orientation[i] !== 0;
      if (i === nBuffer) buffer = bTwisted ? "twisted" : "ok";
      else if (bTwisted) nFlips++;
      continue;
    }
    nParity += aCycle.length - 1;
    if (bHasBuffer) {
      buffer = "moved";
      nCodes += aCycle.length - 1;
    } else {
      nExtra++;
      nCodes += aCycle.length + 1;
    }
  }
  return { buffer, nFlips, nCycles: nExtra, nCodes, nParity: nParity % 2 };
}

/** All permutations of a list. */
function permutations(a: number[]): number[][] {
  if (a.length <= 1) return [a];
  return a.flatMap((x, i) => permutations([...a.slice(0, i), ...a.slice(i + 1)]).map((rest) => [x, ...rest]));
}

/** Brute force: every state of one piece type whose pieces outside aOpen are solved. */
function bruteCount(nPieces: number, nBase: number, aOpen: number[], piece: BldPieceSpec, nParity: number): number {
  let nCount = 0;
  for (const aPerm of permutations(aOpen)) {
    const pieces = Array.from({ length: nPieces }, (_, i) => i);
    aOpen.forEach((nSlot, i) => (pieces[nSlot] = aPerm[i] as number));
    if (permutationParity(pieces) !== nParity) continue;
    for (let nOri = 0; nOri < nBase ** aOpen.length; nOri++) {
      const orientation = new Array<number>(nPieces).fill(0);
      let r = nOri;
      for (const nSlot of aOpen) {
        orientation[nSlot] = r % nBase;
        r = Math.floor(r / nBase);
      }
      if (orientation.reduce((a, b) => a + b, 0) % nBase !== 0) continue;
      const d = describeOrbit({ pieces, orientation }, piece.nBuffer);
      const aAllowed = { any: ["ok", "twisted", "moved"], ok: ["ok"], twisted: ["twisted"], moved: ["moved"], notok: ["twisted", "moved"], oktwisted: ["ok", "twisted"], okmoved: ["ok", "moved"] }[piece.buffer];
      const bFixedOk = piece.aSolved.every((n) => pieces[n] === n && orientation[n] === 0) && piece.aTwisted.every((n) => pieces[n] === n && orientation[n] !== 0);
      const inR = (n: number, a: readonly [number, number]) => n >= a[0] && n <= a[1];
      if (bFixedOk && aAllowed.includes(d.buffer) && inR(d.nFlips, piece.aFlips) && inR(d.nCycles, piece.aCycles) && inR(d.nCodes, piece.aCodes)) nCount++;
    }
  }
  return nCount;
}

describe("BLD scrambles: counting", () => {
  it("the default spec counts every 3x3x3 state", () => {
    expect(countBldStates(defaultBldSpec).nStates / 43252003274489856000).toBeCloseTo(1, 12);
  });

  it("matches csTimer's example: corners solved (buffer UBL ok, no twists, no targets), edges any with UF solved", () => {
    const s = spec({ corners: { nBuffer: 2, buffer: "ok", aFlips: [0, 0], aCodes: [0, 0] }, edges: { nBuffer: 2, aSolved: [0] } });
    expect(countBldStates(s).nStates).toBe(20437401600);
    expect(countBldStates(s).nProbability).toBeCloseTo(4.725e-10, 12);
  });

  it("matches a brute-force count on small open sets (corners and edges, many spec variants)", () => {
    const rand = seededRandom(31);
    for (let i = 0; i < 60; i++) {
      const bCorners = i % 2 === 0;
      const nPieces = bCorners ? 8 : 12;
      const nBase = bCorners ? 3 : 2;
      // Five open slots (buffer among them); everything else must be solved.
      const aOpen = [0, 1, 2, 3, 4];
      const nBuffer = Math.floor(rand() * 5);
      const aSolvedOutside = Array.from({ length: nPieces }, (_, k) => k).filter((k) => !aOpen.includes(k));
      const aBufferStates = ["any", "ok", "twisted", "moved", "notok", "oktwisted", "okmoved"] as const;
      const r = () => Math.floor(rand() * 6);
      const lo = (a: number, b: number) => [Math.min(a, b), Math.max(a, b)] as [number, number];
      const piece: BldPieceSpec = {
        nBuffer,
        buffer: aBufferStates[Math.floor(rand() * 7)] as BldPieceSpec["buffer"],
        aSolved: aSolvedOutside,
        aTwisted: rand() < 0.3 ? [aOpen.find((n) => n !== nBuffer) as number] : [],
        aFlips: lo(r(), r()),
        aCycles: lo(r() % 3, r() % 3),
        aCodes: lo(r(), r() + 2),
      };
      for (const nParity of [0, 1]) {
        expect(countOrbitStates(bCorners ? "corners" : "edges", piece, nParity), `${i} ${JSON.stringify(piece)} p${nParity}`).toBe(bruteCount(nPieces, nBase, aOpen, piece, nParity));
      }
    }
  });
});

describe("BLD scrambles: drawing", () => {
  it("drawn states are reachable and meet the spec", () => {
    const rand = seededRandom(7);
    const aSpecs = [
      spec({ corners: { nBuffer: 2, buffer: "ok", aFlips: [0, 0], aCodes: [0, 0] }, edges: { nBuffer: 2, aSolved: [0] } }),
      spec({ edges: { buffer: "moved", aCycles: [2, 3], aCodes: [12, 14], aFlips: [1, 2] }, corners: { aTwisted: [4], aSolved: [5] }, parity: "odd" }),
      spec({ corners: { buffer: "twisted", aCodes: [8, 10] }, edges: { buffer: "okmoved", aFlips: [0, 0] }, parity: "even" }),
    ];
    for (const s of aSpecs) {
      for (let i = 0; i < 200; i++) {
        const state = randomBldState(s, rand);
        if (!state) throw new Error("no state");
        expect(permutationParity(state.CORNERS.pieces)).toBe(permutationParity(state.EDGES.pieces));
        expect(state.CORNERS.orientation.reduce((a, b) => a + b, 0) % 3).toBe(0);
        expect(state.EDGES.orientation.reduce((a, b) => a + b, 0) % 2).toBe(0);
        if (s.parity !== "any") expect(permutationParity(state.EDGES.pieces)).toBe(s.parity === "odd" ? 1 : 0);
        for (const [orbit, piece] of [[state.CORNERS, s.corners], [state.EDGES, s.edges]] as const) {
          const d = describeOrbit(orbit, piece.nBuffer);
          for (const n of piece.aSolved) expect([orbit.pieces[n], orbit.orientation[n]]).toEqual([n, 0]);
          for (const n of piece.aTwisted) expect(orbit.pieces[n] === n && orbit.orientation[n] !== 0).toBe(true);
          expect(d.nFlips).toBeGreaterThanOrEqual(piece.aFlips[0]);
          expect(d.nFlips).toBeLessThanOrEqual(piece.aFlips[1]);
          expect(d.nCycles).toBeGreaterThanOrEqual(piece.aCycles[0]);
          expect(d.nCycles).toBeLessThanOrEqual(piece.aCycles[1]);
          expect(d.nCodes).toBeGreaterThanOrEqual(piece.aCodes[0]);
          expect(d.nCodes).toBeLessThanOrEqual(piece.aCodes[1]);
        }
      }
    }
  });

  it("is uniform: a spec with 3 states draws each about a third of the time", () => {
    // Everything solved except the buffer and one corner, both home: solved or twisted opposite ways.
    const s = spec({ corners: { buffer: "oktwisted", aSolved: [2, 3, 4, 5, 6, 7] }, edges: { buffer: "ok", aFlips: [0, 0], aCodes: [0, 0] } });
    expect(countBldStates(s).nStates).toBe(3);
    const rand = seededRandom(5);
    const mSeen = new Map<string, number>();
    for (let i = 0; i < 3000; i++) {
      const key = JSON.stringify(randomBldState(s, rand)?.CORNERS.orientation);
      mSeen.set(key, (mSeen.get(key) ?? 0) + 1);
    }
    expect(mSeen.size).toBe(3);
    for (const n of mSeen.values()) expect(Math.abs(n - 1000)).toBeLessThan(120);
  });

  it("returns null when nothing fits", () => {
    expect(randomBldState(spec({ corners: { buffer: "moved", aCodes: [0, 0] } }))).toBeNull();
  });
});
