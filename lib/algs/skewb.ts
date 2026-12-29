/*
 * Skewb sticker model of the Alg Trainer (NS / EG2 sets): 8 corners x 3 stickers and 6 centres at points of
 * a cube (x right, y up, z front). A state lists the colour (home face) per slot; moves are slot permutations.
 *
 * Notation of the sheets (Sarah's): R B F L turn the top corners at back right, back left, front right and
 * front left, r b f l the bottom corners below them, all clockwise seen from that corner; S and H are
 * sledge (R' F R F') and hedge (F R' F' R); x y z rotations. The case is set up by the inverse algorithm,
 * so the solved layer is at the bottom.
 */

type Vec = readonly [number, number, number];
type Perm = readonly number[];

const vec = (a: readonly number[]): Vec => [a[0], a[1], a[2]] as Vec;
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sKey = (p: Vec, n: Vec) => `${p.join()}|${n.join()}`;

const A_SLOTS: { p: Vec; n: Vec }[] = [];
for (const nX of [-1, 1])
  for (const nY of [-1, 1])
    for (const nZ of [-1, 1])
      for (let k = 0; k < 3; k++) {
        const p = vec([nX, nY, nZ]);
        A_SLOTS.push({ p, n: vec([0, 1, 2].map((d) => (d === k ? (p[d] as number) : 0))) });
      }
for (let k = 0; k < 3; k++)
  for (const nSign of [-1, 1]) {
    const n = vec([0, 1, 2].map((d) => (d === k ? nSign : 0)));
    A_SLOTS.push({ p: n, n });
  }
const M_SLOT = new Map(A_SLOTS.map((s, i) => [sKey(s.p, s.n), i]));

/** Faces in diagram order; a colour is the index of its home face. */
const A_FACES = ["U", "F", "R", "B", "L", "D"] as const;
const A_FACE_NORMALS: readonly Vec[] = [
  [0, 1, 0],
  [0, 0, 1],
  [1, 0, 0],
  [0, 0, -1],
  [-1, 0, 0],
  [0, -1, 0],
];
const faceOf = (n: Vec) => A_FACE_NORMALS.findIndex((m) => m[0] === n[0] && m[1] === n[1] && m[2] === n[2]);
const A_SLOT_FACE = A_SLOTS.map((s) => faceOf(s.n));

/** perm[i]: the slot the sticker in slot i moves to. */
function permOf(f: (v: Vec) => Vec, bMoves: (p: Vec) => boolean): Perm {
  return A_SLOTS.map((s, i) => (bMoves(s.p) ? (M_SLOT.get(sKey(f(s.p), f(s.n))) as number) : i));
}

export type SkewbState = readonly number[];

function applyPerm(st: SkewbState, p: Perm): number[] {
  const out = new Array<number>(st.length);
  st.forEach((n, i) => (out[p[i] as number] = n));
  return out;
}

export const solvedSkewb = (): SkewbState => [...A_SLOT_FACE];

const M_ROTATION: Record<"x" | "y" | "z", (v: Vec) => Vec> = {
  x: (v) => [v[0], v[2], -v[1]],
  y: (v) => [-v[2], v[1], v[0]],
  z: (v) => [v[1], -v[0], v[2]],
};
const M_ROT_PERM = {
  x: permOf(M_ROTATION.x, () => true),
  y: permOf(M_ROTATION.y, () => true),
  z: permOf(M_ROTATION.z, () => true),
};

/** Clockwise (seen from outside) third turn about the corner d. */
function cornerTurn(d: Vec): (v: Vec) => Vec {
  const bOdd = d.filter((n) => n < 0).length % 2 === 1;
  return (v) => {
    const w = [v[0] * d[0], v[1] * d[1], v[2] * d[2]] as const;
    const r = bOdd ? [w[2], w[0], w[1]] : [w[1], w[2], w[0]];
    return vec([0, 1, 2].map((k) => (r[k] as number) * (d[k] as number)));
  };
}
const turnPerm = (d: Vec) => permOf(cornerTurn(d), (p) => dot(p, d) > 0);

const M_CORNER: Record<string, Vec> = {
  R: [1, 1, -1],
  B: [-1, 1, -1],
  F: [1, 1, 1],
  L: [-1, 1, 1],
  r: [1, -1, -1],
  b: [-1, -1, -1],
  f: [1, -1, 1],
  l: [-1, -1, 1],
};
const M_TURN_PERM = Object.fromEntries(Object.entries(M_CORNER).map(([s, d]) => [s, turnPerm(d)])) as Record<string, Perm>;

type Move = { m: string; n: number };
const M_MACRO: Record<string, readonly Move[]> = {
  S: [
    { m: "R", n: -1 },
    { m: "F", n: 1 },
    { m: "R", n: 1 },
    { m: "F", n: -1 },
  ],
  H: [
    { m: "F", n: 1 },
    { m: "R", n: -1 },
    { m: "F", n: -1 },
    { m: "R", n: 1 },
  ],
};

const invert = (a: readonly Move[]): Move[] => [...a].reverse().map(({ m, n }) => ({ m, n: -n }));
const mod = (n: number, k: number) => ((n % k) + k) % k;

/** Moves of an algorithm, or the first token that is not a move. "(cancel)" notes and "A/B" choices (first) are allowed. */
export function parseSkewb(sAlg: string): { aMoves: Move[] } | { sBad: string } {
  const aMoves: Move[] = [];
  const aTokens = sAlg
    .replace(/\(cancel\)/gi, " ")
    .replace(/[()[\].]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  for (const sToken of aTokens) {
    const m = /^([RrBbFfLlxyzSH])(\d*)('?)$/.exec(sToken.split("/")[0] as string);
    if (!m) return { sBad: sToken };
    aMoves.push({ m: m[1] as string, n: (m[2] ? Number(m[2]) : 1) * (m[3] ? -1 : 1) });
  }
  return { aMoves };
}

function run(st: SkewbState, aMoves: readonly Move[]): SkewbState {
  let out = st;
  for (const { m, n } of aMoves) {
    const macro = M_MACRO[m];
    if (macro) {
      const seq = n < 0 ? invert(macro) : macro;
      for (let i = 0; i < Math.abs(n); i++) out = run(out, seq);
    } else if (m === "x" || m === "y" || m === "z") for (let i = 0; i < mod(n, 4); i++) out = applyPerm(out, M_ROT_PERM[m]);
    else for (let i = 0; i < mod(n, 3); i++) out = applyPerm(out, M_TURN_PERM[m] as Perm);
  }
  return out;
}

const movesOf = (sAlg: string): Move[] => {
  const parsed = parseSkewb(sAlg);
  return "aMoves" in parsed ? parsed.aMoves : [];
};

/** The case an algorithm solves: its inverse applied to a solved Skewb. */
export const skewbCase = (sAlg: string): SkewbState => run(solvedSkewb(), invert(movesOf(sAlg)));

function isSkewbSolved(st: SkewbState): boolean {
  const aColour = new Array<number>(6).fill(-1);
  return st.every((nColour, i) => {
    const nFace = A_SLOT_FACE[i] as number;
    if (aColour[nFace] === -1) aColour[nFace] = nColour;
    return aColour[nFace] === nColour;
  });
}

/** The y rotation an algorithm needs in front to solve the case, null when it does not solve it. */
export function skewbPre(st: SkewbState, sAlg: string): string | null {
  const aMoves = movesOf(sAlg);
  return ["", "y", "y2", "y'"].find((_, nY) => isSkewbSolved(run(st, [{ m: "y", n: nY }, ...aMoves]))) ?? null;
}

export const skewbSolves = (st: SkewbState, sAlg: string): boolean => skewbPre(st, sAlg) !== null;

// ---------- 24 rotations ----------

/** Rotations as functions on vectors (signed permutation matrices with determinant 1), identity first. */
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
          // Odd coordinate permutations need an odd number of sign flips for determinant 1.
          const nFlips = [nSx, nSy, nSz].filter((n) => n < 0).length;
          if ((nFlips + (nPerm >= 3 ? 1 : 0)) % 2 !== 0) continue;
          const aSign = [nSx, nSy, nSz];
          out.push((v) => vec([0, 1, 2].map((k) => (aSign[k] as number) * (v[a[k] as number] as number))));
        }
  });
  return out;
})();
const A_ROT_PERMS: Perm[] = A_ROT24.map((f) => permOf(f, () => true));

// ---------- Diagram ----------

/** Seen from outside, U-top: [right, down] directions of each face's sticker grid. */
const M_VIEW: Record<(typeof A_FACES)[number], [Vec, Vec]> = {
  U: [
    [1, 0, 0],
    [0, 0, 1],
  ],
  F: [
    [1, 0, 0],
    [0, -1, 0],
  ],
  R: [
    [0, 0, -1],
    [0, -1, 0],
  ],
  B: [
    [-1, 0, 0],
    [0, -1, 0],
  ],
  L: [
    [0, 0, 1],
    [0, -1, 0],
  ],
  D: [
    [1, 0, 0],
    [0, 0, -1],
  ],
};

/**
 * Diagram of a case: faces U F R B L, each as centre, top left, top right, bottom left, bottom right (25 face
 * letters). The case is turned so a solved face is at the bottom and recoloured so that face is white (D) and
 * as many stickers as possible have their usual colours.
 */
export function skewbDiagram(st: SkewbState): string {
  const nD = 5;
  const bUniform = (s: SkewbState) => A_SLOTS.every((_, i) => A_SLOT_FACE[i] !== nD || s[i] === s[A_SLOT_FACE.indexOf(nD)]);
  const turned = A_ROT_PERMS.map((p) => applyPerm(st, p)).find(bUniform) as SkewbState;
  const nLayer = turned[A_SLOT_FACE.indexOf(nD)] as number;
  let best: { nMatch: number; aMap: number[] } | null = null;
  for (const g of A_ROT24) {
    const aMap = A_FACE_NORMALS.map((n) => faceOf(g(n)));
    if (aMap[nLayer] !== nD) continue;
    const nMatch = turned.filter((c, i) => aMap[c] === A_SLOT_FACE[i]).length;
    if (!best || nMatch > best.nMatch) best = { nMatch, aMap };
  }
  const aMap = (best as { aMap: number[] }).aMap;
  let sOut = "";
  for (const sFace of ["U", "F", "R", "B", "L"] as const) {
    const nFace = A_FACES.indexOf(sFace);
    const [right, down] = M_VIEW[sFace];
    const aCells: string[] = new Array<string>(5).fill("?");
    A_SLOTS.forEach((s, i) => {
      if (A_SLOT_FACE[i] !== nFace) return;
      const nCell = s.p.filter((v) => v !== 0).length === 1 ? 0 : 1 + (dot(s.p, down) > 0 ? 2 : 0) + (dot(s.p, right) > 0 ? 1 : 0);
      aCells[nCell] = A_FACES[aMap[turned[i] as number] as number] as string;
    });
    sOut += aCells.join("");
  }
  return sOut;
}

// ---------- WCA scramble set-up ----------

/** WCA notation turns the four corners away from the fixed URF corner. */
const A_WCA: readonly [string, Vec][] = [
  ["R", [1, -1, -1]],
  ["U", [-1, 1, -1]],
  ["L", [-1, -1, 1]],
  ["B", [-1, -1, -1]],
];
const A_ALL_CORNERS: Vec[] = Object.values(M_CORNER);

interface PushTables {
  aTurns: { d: Vec; bCw: boolean; p: Perm }[];
  aConj: number[][];
  aCompose: number[][];
  aAntipode: [number, number][];
}
let tables: PushTables | null = null;

const identityLabels = () => A_SLOTS.map((_, i) => i);
const seqKey = (aPerms: readonly Perm[]) => aPerms.reduce<SkewbState>(applyPerm, identityLabels()).join();

/** Tables to move rotations behind turns and to replace a turn by its opposite corner plus a rotation. */
function pushTables(): PushTables {
  if (tables) return tables;
  const aTurns = A_ALL_CORNERS.flatMap((d) => {
    const p = turnPerm(d);
    return [
      { d, bCw: true, p },
      { d, bCw: false, p: p.map((n) => p[n] as number) },
    ];
  });
  const M_ROT_INDEX = new Map(A_ROT_PERMS.map((p, i) => [seqKey([p]), i]));
  const M_TURN_INDEX = new Map(aTurns.map((t, i) => [seqKey([t.p]), i]));
  const aConj = A_ROT_PERMS.map((q) =>
    aTurns.map((t) => {
      const sWant = seqKey([q, t.p]);
      return aTurns.findIndex((u) => seqKey([u.p, q]) === sWant);
    }),
  );
  const aCompose = A_ROT_PERMS.map((a) => A_ROT_PERMS.map((b) => M_ROT_INDEX.get(seqKey([a, b])) as number));
  const aAntipode = aTurns.map((t): [number, number] => {
    const sWant = seqKey([t.p]);
    for (let nT = 0; nT < aTurns.length; nT++) {
      const u = aTurns[nT];
      if (!u || dot(u.d, t.d) !== -3) continue;
      for (let nQ = 0; nQ < A_ROT_PERMS.length; nQ++) if (seqKey([u.p, A_ROT_PERMS[nQ] as Perm]) === sWant) return [nT, nQ];
    }
    return [M_TURN_INDEX.get(sWant) as number, 0];
  });
  tables = { aTurns, aConj, aCompose, aAntipode };
  return tables;
}

/** Slot permutations of a move list (rotations as {nRot}, turns as {nTurn}). */
function elementary(aMoves: readonly Move[], t: PushTables): ({ nRot: number } | { nTurn: number })[] {
  const out: ({ nRot: number } | { nTurn: number })[] = [];
  for (const { m, n } of aMoves) {
    const macro = M_MACRO[m];
    if (macro) {
      const seq = n < 0 ? invert(macro) : macro;
      for (let i = 0; i < Math.abs(n); i++) out.push(...elementary(seq, t));
    } else if (m === "x" || m === "y" || m === "z") {
      const sKeyRot = seqKey([M_ROT_PERM[m]]);
      const nRot = A_ROT_PERMS.findIndex((p) => seqKey([p]) === sKeyRot);
      for (let i = 0; i < mod(n, 4); i++) out.push({ nRot });
    } else {
      const d = M_CORNER[m] as Vec;
      const nK = mod(n, 3);
      if (nK === 0) continue;
      const nTurn = t.aTurns.findIndex((u) => dot(u.d, d) === 3 && u.bCw === (nK === 1));
      out.push({ nTurn });
    }
  }
  return out;
}

/**
 * WCA moves (R U L B, fixed URF corner) that set up the case from a solved Skewb with a solved face on top:
 * a random one of the case's solved faces and sides. The scramble generator solves this state and inverts it.
 */
export function skewbSetup(sCaseAlg: string, rand: () => number = Math.random): string {
  const t = pushTables();
  const aInverse = invert(movesOf(sCaseAlg));
  const X = run(solvedSkewb(), aInverse);
  const nU = 0;
  const bUniformU = (s: SkewbState) => A_SLOTS.every((_, i) => A_SLOT_FACE[i] !== nU || s[i] === s[A_SLOT_FACE.indexOf(nU)]);
  const aUp = A_ROT_PERMS.map((_, i) => i).filter((i) => bUniformU(applyPerm(X, A_ROT_PERMS[i] as Perm)));
  const nUp = aUp[Math.floor(rand() * aUp.length)] as number;
  const aUrf = A_SLOTS.map((_, i) => i).filter((i) => dot(A_SLOTS[i]?.p as Vec, [1, 1, 1]) === 3);
  const nPre = A_ROT_PERMS.findIndex((p) => {
    const s = applyPerm(run(applyPerm(solvedSkewb(), p), aInverse), A_ROT_PERMS[nUp] as Perm);
    return aUrf.every((i) => s[i] === A_SLOT_FACE[i]);
  });
  const aOps = [{ nRot: Math.max(0, nPre) }, ...elementary(aInverse, t), { nRot: nUp }];
  let nPending = 0;
  const aOut: string[] = [];
  for (const op of aOps) {
    if ("nRot" in op) {
      nPending = t.aCompose[nPending]?.[op.nRot] as number;
      continue;
    }
    let nTurn = t.aConj[nPending]?.[op.nTurn] as number;
    if (dot(t.aTurns[nTurn]?.d as Vec, [1, 1, 1]) > 0) {
      const [nOther, nRot] = t.aAntipode[nTurn] as [number, number];
      nTurn = nOther;
      nPending = t.aCompose[nRot]?.[nPending] as number;
    }
    const turn = t.aTurns[nTurn];
    const wca = A_WCA.find(([, d]) => turn && dot(d, turn.d) === 3);
    if (wca && turn) aOut.push(turn.bCw ? wca[0] : `${wca[0]}'`);
  }
  return aOut.join(" ");
}

/** A WCA Skewb move sequence (R U L B) on the sticker model; for tests and checks. */
export function applyWcaSkewb(st: SkewbState, sAlg: string): SkewbState {
  let out = st;
  for (const sToken of sAlg.split(/\s+/).filter(Boolean)) {
    const wca = A_WCA.find(([s]) => s === sToken[0]);
    if (!wca) continue;
    const p = turnPerm(wca[1]);
    for (let i = 0; i < (sToken.endsWith("'") ? 2 : 1); i++) out = applyPerm(out, p);
  }
  return out;
}

/** Every rotation of a state; the scramble only has to match one of them. */
export const skewbRotations = (st: SkewbState): SkewbState[] => A_ROT_PERMS.map((p) => applyPerm(st, p));
