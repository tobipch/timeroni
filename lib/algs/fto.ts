/*
 * FTO sticker model of the Alg Trainer (TCP set): an octahedron |x|+|y|+|z| = 1, each face (octant) split
 * into 9 triangles. Notation as in the TCP document (CIF): U F R L B D BR BL turns, w (wide) and s (slice)
 * turns, and {A,B} rotations that put face A on top and face B in front. The start orientation has U on top
 * and F (below the front vertex) in front.
 */

type Vec = readonly [number, number, number];
type Perm = readonly number[];

const vec = (a: readonly number[]): Vec => [a[0], a[1], a[2]] as Vec;
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a: Vec, n: number): Vec => [a[0] * n, a[1] * n, a[2] * n];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const same = (a: Vec, b: Vec) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

const A_NORMALS: Vec[] = [];
for (const a of [1, -1]) for (const b of [1, -1]) for (const c of [1, -1]) A_NORMALS.push([a, b, c]);

/** Corners of the 9 triangles of a face in barycentric coordinates (times 3). */
const A_TRIS: Vec[][] = [];
for (let i = 0; i < 3; i++)
  for (let j = 0; j < 3 - i; j++) {
    const k = 2 - i - j;
    A_TRIS.push([
      [i + 1, j, k],
      [i, j + 1, k],
      [i, j, k + 1],
    ]);
    if (i + j < 2 && k > 0)
      A_TRIS.push([
        [i + 1, j + 1, k - 1],
        [i + 1, j, k],
        [i, j + 1, k],
      ]);
  }

const faceVerts = (n: Vec): Vec[] => [
  [n[0], 0, 0],
  [0, n[1], 0],
  [0, 0, n[2]],
];

/** One slot per sticker: face normal, centre and the triangle's corners (3D). */
const A_FTO_SLOTS: { n: Vec; c: Vec; aPoints: Vec[] }[] = [];
for (const n of A_NORMALS) {
  const aVerts = faceVerts(n);
  for (const aTri of A_TRIS) {
    const aPoints = aTri.map((b) => vec([0, 1, 2].map((d) => (b[0] * ((aVerts[0] as Vec)[d] as number) + b[1] * ((aVerts[1] as Vec)[d] as number) + b[2] * ((aVerts[2] as Vec)[d] as number)) / 3)));
    const c = vec([0, 1, 2].map((d) => aPoints.reduce((nSum, p) => nSum + (p[d] as number), 0) / 3));
    A_FTO_SLOTS.push({ n, c, aPoints });
  }
}
const sKey = (n: Vec, c: Vec) => `${n.join()}|${c.map((v) => Math.round(v * 900)).join()}`;
const M_SLOT = new Map(A_FTO_SLOTS.map((s, i) => [sKey(s.n, s.c), i]));

/** Third turn about d, clockwise seen from outside. */
function turnFn(d: Vec): (v: Vec) => Vec {
  const bOdd = d.filter((n) => n < 0).length % 2 === 1;
  return (v) => {
    const w = [v[0] * d[0], v[1] * d[1], v[2] * d[2]] as const;
    const r = bOdd ? [w[2], w[0], w[1]] : [w[1], w[2], w[0]];
    return vec([0, 1, 2].map((k) => (r[k] as number) * (d[k] as number)));
  };
}
function permOf(f: (v: Vec) => Vec, bMoves: (c: Vec) => boolean): Perm {
  return A_FTO_SLOTS.map((s, i) => (bMoves(s.c) ? (M_SLOT.get(sKey(f(s.n), f(s.c))) as number) : i));
}
function applyPerm<T>(st: readonly T[], p: Perm): T[] {
  const out = new Array<T>(st.length);
  st.forEach((x, i) => (out[p[i] as number] = x));
  return out;
}

export type FtoFace = "U" | "D" | "F" | "R" | "BR" | "B" | "BL" | "L";
type Orientation = { u: Vec; f: Vec };
const O_START: Orientation = { u: [1, 1, 1], f: [-1, -1, 1] };

/** Face normals by name for an orientation: U on top, the others by their direction around it. */
function labels(o: Orientation): Record<FtoFace, Vec> {
  const fh = sub(o.f, scale(o.u, dot(o.f, o.u) / 3));
  const right = cross(o.u, fh);
  const aSides: FtoFace[] = ["F", "R", "BR", "B", "BL", "L"];
  const out: Partial<Record<FtoFace, Vec>> = { U: o.u, D: scale(o.u, -1) };
  for (const n of A_NORMALS) {
    if (Math.abs(dot(n, o.u)) === 3) continue;
    const h = sub(n, scale(o.u, dot(n, o.u) / 3));
    const nAngle = ((Math.atan2(dot(h, right), dot(h, fh)) * 180) / Math.PI + 360) % 360;
    out[aSides[Math.round(nAngle / 60) % 6] as FtoFace] = n;
  }
  return out as Record<FtoFace, Vec>;
}
const M_START = labels(O_START);
/** Name of a face (by its normal) in the start orientation. */
const ftoFaceName = (n: Vec): FtoFace => ((Object.entries(M_START) as [FtoFace, Vec][]).find(([, m]) => same(m, n)) as [FtoFace, Vec])[0];

type Move = { aRot: [FtoFace, FtoFace] } | { face: FtoFace; kind: "" | "w" | "s"; n: number };

/** Moves of an algorithm, or the first token that is not a move. */
export function parseFto(sAlg: string): { aMoves: Move[] } | { sBad: string } {
  const s = sAlg
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[()]/g, " ")
    .replace(/\{\s*([A-Z]+)\s*,\s*([A-Z]+)\s*\}/g, " {$1,$2} ");
  const aMoves: Move[] = [];
  for (const sToken of s.split(/\s+/).filter(Boolean)) {
    const rot = /^\{(BR|BL|U|D|F|B|R|L),(BR|BL|U|D|F|B|R|L)\}$/.exec(sToken);
    if (rot) {
      aMoves.push({ aRot: [rot[1] as FtoFace, rot[2] as FtoFace] });
      continue;
    }
    const m = /^(BR|BL|U|D|F|B|R|L)(w|s)?(2?)('?)$/.exec(sToken) ?? /^(br|bl|u|d|f|b|r|l)()(2?)('?)$/.exec(sToken);
    if (!m) return { sBad: sToken };
    const sFace = (m[1] as string).toUpperCase() as FtoFace;
    const kind = (m[2] || (m[1] === (m[1] as string).toLowerCase() ? "w" : "")) as "" | "w" | "s";
    aMoves.push({ face: sFace, kind, n: (m[3] ? 2 : 1) * (m[4] ? -1 : 1) });
  }
  return { aMoves };
}

const mod = (n: number, k: number) => ((n % k) + k) % k;

/** Fixed-space turns of an algorithm: [normal, layer kind, clockwise thirds]; rotations only rename faces. */
function turnsOf(aMoves: readonly Move[]): { n: Vec; kind: "" | "w" | "s"; k: number }[] | null {
  let o = O_START;
  const out: { n: Vec; kind: "" | "w" | "s"; k: number }[] = [];
  for (const mv of aMoves) {
    const names = labels(o);
    if ("aRot" in mv) {
      if (mv.aRot[0] === mv.aRot[1] || Math.abs(dot(names[mv.aRot[0]], names[mv.aRot[1]])) !== 1) return null;
      o = { u: names[mv.aRot[0]], f: names[mv.aRot[1]] };
      continue;
    }
    out.push({ n: names[mv.face], kind: mv.kind, k: mod(mv.n, 3) });
  }
  return out;
}

const M_LAYER: Record<"" | "w" | "s", (c: Vec, n: Vec) => boolean> = {
  "": (c, n) => dot(c, n) > 1 / 3 + 1e-9,
  w: (c, n) => dot(c, n) > -1 / 3 + 1e-9,
  s: (c, n) => Math.abs(dot(c, n)) < 1 / 3 - 1e-9,
};
const layerPerm = (n: Vec, kind: "" | "w" | "s") => permOf(turnFn(n), (c) => M_LAYER[kind](c, n));

export type FtoState = readonly FtoFace[];
const A_SOLVED: FtoState = A_FTO_SLOTS.map((s) => ftoFaceName(s.n));

function runTurns<T>(st: readonly T[], aTurns: readonly { n: Vec; kind: "" | "w" | "s"; k: number }[]): T[] {
  let out = [...st];
  for (const t of aTurns) {
    const p = layerPerm(t.n, t.kind);
    for (let i = 0; i < t.k; i++) out = applyPerm(out, p);
  }
  return out;
}

const movesOf = (sAlg: string): Move[] => {
  const parsed = parseFto(sAlg);
  return "aMoves" in parsed ? parsed.aMoves : [];
};

/** The case an algorithm solves; colours named by their face in the start orientation. */
export function ftoCase(sAlg: string): FtoState {
  const aTurns = turnsOf(movesOf(sAlg)) ?? [];
  const aIds = A_FTO_SLOTS.map((_, i) => i);
  const after = runTurns(aIds, aTurns);
  const out = new Array<FtoFace>(aIds.length);
  after.forEach((nFrom, i) => (out[nFrom] = A_SOLVED[i] as FtoFace));
  return out;
}

function isFtoSolved(st: FtoState): boolean {
  return A_NORMALS.every((n) => {
    const a = st.filter((_, i) => same(A_FTO_SLOTS[i]?.n as Vec, n));
    return a.every((x) => x === a[0]);
  });
}

const U_TURN = (k: number) => ({ n: M_START.U, kind: "" as const, k });

/** The U turn an algorithm needs in front to solve the case (one may be left after it), null when it does not solve it. */
export function ftoPre(st: FtoState, sAlg: string): string | null {
  const aTurns = turnsOf(movesOf(sAlg));
  if (!aTurns) return null;
  for (let a = 0; a < 3; a++) {
    const after = runTurns(st, [U_TURN(a), ...aTurns]);
    for (let b = 0; b < 3; b++) if (isFtoSolved(runTurns(after, [U_TURN(b)]))) return ["", "U", "U'"][a] as string;
  }
  return null;
}

export const ftoSolves = (st: FtoState, sAlg: string): boolean => ftoPre(st, sAlg) !== null;

/** An FTO scramble (start orientation, face turns only) applied to a solved FTO; for tests and set-ups. */
export function applyFtoScramble(sAlg: string): FtoState | null {
  const aMoves = movesOf(sAlg);
  if (aMoves.some((m) => "aRot" in m || m.kind !== "")) return null;
  return runTurns(A_SOLVED, turnsOf(aMoves) ?? []);
}

// ---------- Geometry for the Solver (lib/solver/ftoSteps.ts) ----------

/** Face and piece kind of every sticker slot in the start orientation. */
export function ftoSlots(): { face: FtoFace; kind: "corner" | "edge" | "triangle" }[] {
  return A_FTO_SLOTS.map((s) => {
    // Largest coordinate of a sticker's centre: corner 7/9, triangle 5/9, edge 4/9.
    const nMax = Math.max(...s.c.map(Math.abs));
    return { face: ftoFaceName(s.n), kind: nMax > 0.6 ? "corner" : nMax > 0.5 ? "triangle" : "edge" };
  });
}

/** Clockwise turn of a face: the sticker in slot i goes to slot result[i]. */
export const ftoFaceTurn = (face: FtoFace): Perm => layerPerm(M_START[face], "");

/** The 24 whole-puzzle rotations as slot permutations. */
export const ftoRotationPerms = (): Perm[] => A_ROT24.map((f) => permOf(f, () => true));

/** Name of each face after a rotation that brings `top` to U (which of the three does not matter to the caller). */
export function ftoNamesWithTop(top: FtoFace): Record<FtoFace, FtoFace> {
  const u = M_START[top];
  const held = labels({ u, f: A_NORMALS.find((n) => dot(n, u) === -1) as Vec });
  return Object.fromEntries((Object.entries(held) as [FtoFace, Vec][]).map(([sName, n]) => [ftoFaceName(n), sName])) as Record<FtoFace, FtoFace>;
}

// ---------- Set-up without rotations ----------

const A_ROT24: ((v: Vec) => Vec)[] = (() => {
  const out: ((v: Vec) => Vec)[] = [];
  const aPerms = [
    [0, 1, 2],
    [1, 2, 0],
    [2, 0, 1],
    [0, 2, 1],
    [2, 1, 0],
    [1, 0, 2],
  ];
  aPerms.forEach((a, nPerm) => {
    for (const nSx of [1, -1])
      for (const nSy of [1, -1])
        for (const nSz of [1, -1]) {
          const nFlips = [nSx, nSy, nSz].filter((n) => n < 0).length;
          if ((nFlips + (nPerm >= 3 ? 1 : 0)) % 2 !== 0) continue;
          const aSign = [nSx, nSy, nSz];
          out.push((v) => vec([0, 1, 2].map((k) => (aSign[k] as number) * (v[a[k] as number] as number))));
        }
  });
  return out;
})();

/**
 * Face turns (start orientation, no rotations, wide or slice turns) that set up the case of an algorithm on a
 * solved FTO: the inverse algorithm with every wide and slice turn written as face turns plus a rotation that
 * is carried to the end. Null when the rotations do not cancel out.
 */
export function ftoSetup(sAlg: string): string | null {
  const aTurns = turnsOf(movesOf(sAlg));
  if (!aTurns) return null;
  const aIds = A_FTO_SLOTS.map((_, i) => i);
  const sKeyOf = (a: readonly Perm[]) => a.reduce<number[]>((s, p) => applyPerm(s, p), aIds).join();
  const aRot = A_ROT24.map((f) => permOf(f, () => true));
  const aFaceTurns = A_NORMALS.flatMap((n) => [1, 2].map((k) => ({ n, k, p: k === 1 ? layerPerm(n, "") : ([layerPerm(n, ""), layerPerm(n, "")] as const) })));
  const facePerm = (t: (typeof aFaceTurns)[number]): Perm[] => (t.k === 1 ? [t.p as Perm] : [...(t.p as readonly [Perm, Perm])]);
  const M_ROT = new Map(aRot.map((p, i) => [sKeyOf([p]), i]));
  // Inverse algorithm as fixed-space layer turns.
  const aInverse = [...aTurns].reverse().map((t) => ({ ...t, k: mod(-t.k, 3) }));
  /** A layer turn as face turns plus a rotation (index), by search. */
  const decompose = (n: Vec, kind: "" | "w" | "s", k: number): { aFaces: number[]; nRot: number } => {
    const p = layerPerm(n, kind);
    const aWant: Perm[] = Array.from({ length: k }, () => p);
    const sWant = sKeyOf(aWant);
    const nFace = aFaceTurns.findIndex((t) => same(t.n, n) && t.k === k);
    if (kind === "") return { aFaces: [nFace], nRot: M_ROT.get(sKeyOf([])) as number };
    for (let i = 0; i < aFaceTurns.length; i++)
      for (let nR = 0; nR < aRot.length; nR++) if (sKeyOf([...facePerm(aFaceTurns[i] as (typeof aFaceTurns)[number]), aRot[nR] as Perm]) === sWant) return { aFaces: [i], nRot: nR };
    for (let i = 0; i < aFaceTurns.length; i++)
      for (let j = 0; j < aFaceTurns.length; j++) {
        const aPre = [...facePerm(aFaceTurns[i] as (typeof aFaceTurns)[number]), ...facePerm(aFaceTurns[j] as (typeof aFaceTurns)[number])];
        for (let nR = 0; nR < aRot.length; nR++) if (sKeyOf([...aPre, aRot[nR] as Perm]) === sWant) return { aFaces: [i, j], nRot: nR };
      }
    return { aFaces: [], nRot: -1 };
  };
  const nIdentity = M_ROT.get(sKeyOf([])) as number;
  let nPending = nIdentity;
  const aOut: string[] = [];
  for (const t of aInverse) {
    if (t.k === 0) continue;
    const { aFaces, nRot } = decompose(t.n, t.kind, t.k);
    if (nRot < 0) return null;
    for (const nFace of aFaces) {
      const face = aFaceTurns[nFace] as (typeof aFaceTurns)[number];
      // [pending, face] = [face', pending]: the face turn seen through the pending rotation.
      const sWant = sKeyOf([aRot[nPending] as Perm, ...facePerm(face)]);
      const moved = aFaceTurns.find((u) => sKeyOf([...facePerm(u), aRot[nPending] as Perm]) === sWant);
      if (!moved) return null;
      aOut.push(`${ftoFaceName(moved.n)}${moved.k === 2 ? "'" : ""}`);
    }
    // [pending, rot] -> rotation after both.
    nPending = M_ROT.get(sKeyOf([aRot[nPending] as Perm, aRot[nRot] as Perm])) as number;
  }
  return nPending === nIdentity ? aOut.join(" ") : null;
}

// ---------- Net ----------

/** Net of the top half for diagrams: U with R, L, B around it and F below the front corner; [slot, 2D points]. */
export function ftoNet(): [number, number[]][] {
  const up = O_START.u;
  const fh = sub(O_START.f, scale(up, dot(O_START.f, up) / 3));
  const right = cross(up, fh);
  const p2 = (p: Vec): [number, number] => [dot(p, right), dot(p, fh)];
  const aUpVerts = faceVerts(up);
  const M_2D = new Map(aUpVerts.map((v) => [v.join(), p2(v)]));
  const reflect = (p: [number, number], a: [number, number], b: [number, number]): [number, number] => {
    const d = [b[0] - a[0], b[1] - a[1]] as const;
    const t = ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / (d[0] * d[0] + d[1] * d[1]);
    const q = [a[0] + t * d[0], a[1] + t * d[1]] as const;
    return [2 * q[0] - p[0], 2 * q[1] - p[1]];
  };
  const nSide = Math.hypot(...[0, 1].map((k) => (p2(aUpVerts[0] as Vec)[k] as number) - (p2(aUpVerts[1] as Vec)[k] as number)));
  const placed = (n: Vec): Map<string, [number, number]> => {
    const aVerts = faceVerts(n);
    const m = new Map<string, [number, number]>();
    const aShared = aVerts.filter((v) => M_2D.has(v.join()));
    if (aShared.length === 3) aVerts.forEach((v) => m.set(v.join(), M_2D.get(v.join()) as [number, number]));
    else if (aShared.length === 2) {
      const [a, b] = aShared as [Vec, Vec];
      const other = aUpVerts.find((v) => !aShared.some((s) => same(s, v))) as Vec;
      const third = aVerts.find((v) => !M_2D.has(v.join())) as Vec;
      aShared.forEach((v) => m.set(v.join(), M_2D.get(v.join()) as [number, number]));
      m.set(third.join(), reflect(M_2D.get(other.join()) as [number, number], M_2D.get(a.join()) as [number, number], M_2D.get(b.join()) as [number, number]));
    } else {
      const s = aShared[0] as Vec;
      const p0 = M_2D.get(s.join()) as [number, number];
      const aOthers = aVerts.filter((v) => !same(v, s)).sort((a, b) => dot(a, right) - dot(b, right));
      m.set(s.join(), p0);
      m.set((aOthers[0] as Vec).join(), [p0[0] - nSide / 2, p0[1] + nSide * 0.866]);
      m.set((aOthers[1] as Vec).join(), [p0[0] + nSide / 2, p0[1] + nSide * 0.866]);
    }
    return m;
  };
  const out: [number, number[]][] = [];
  for (const sFace of ["U", "R", "L", "B", "F"] as const) {
    const n = M_START[sFace];
    const m = placed(n);
    const aVerts = faceVerts(n);
    A_FTO_SLOTS.forEach((s, i) => {
      if (!same(s.n, n)) return;
      const aPts = s.aPoints.flatMap((p) => {
        const aBary = aVerts.map((v) => dot(p, v));
        const q = [0, 0];
        aVerts.forEach((v, k) => {
          const w = m.get(v.join()) as [number, number];
          q[0] = (q[0] as number) + (aBary[k] as number) * w[0];
          q[1] = (q[1] as number) + (aBary[k] as number) * w[1];
        });
        return q.map((x) => Math.round(x * 1000) / 1000);
      });
      out.push([i, aPts]);
    });
  }
  return out;
}
