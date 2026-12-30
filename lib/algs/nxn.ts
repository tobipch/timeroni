/*
 * NxN sticker model of the Alg Trainer: checks typed algorithms (2x2, 3x3, 5x5) and sets up the 5x5 L2E
 * cases. Stickers sit at coordinates -(N-1)/2..(N-1)/2 (x right, y up, z front). Notation: R, Rw (two
 * layers), 3Rw, 2R / 3R (one inner layer), SiGN r (second layer), M E S (odd N), x y z.
 */

type Vec = readonly [number, number, number];
type Axis = 0 | 1 | 2;

type Face = "U" | "D" | "R" | "L" | "F" | "B";
export interface Sticker {
  p: Vec;
  n: Vec;
  c: Face;
}
export type NxnState = readonly Sticker[];

const M_NORMAL: Record<Face, Vec> = { U: [0, 1, 0], D: [0, -1, 0], R: [1, 0, 0], L: [-1, 0, 0], F: [0, 0, 1], B: [0, 0, -1] };
/** Face -> [axis, side]: R is +x, L is -x and so on. */
const M_SIDE: Record<Face, [Axis, 1 | -1]> = { R: [0, 1], L: [0, -1], U: [1, 1], D: [1, -1], F: [2, 1], B: [2, -1] };

/** A turn: layers at the given coordinates along an axis, k quarter turns right-handed about the +axis. */
interface Turn {
  nAxis: Axis;
  aLayers: number[];
  k: number;
}

const mod = (n: number, k: number) => ((n % k) + k) % k;
const half = (nSize: number) => (nSize - 1) / 2;

function solved(nSize: number): Sticker[] {
  const nH = half(nSize);
  const out: Sticker[] = [];
  for (const [sFace, n] of Object.entries(M_NORMAL) as [Face, Vec][]) {
    const nAxis = n.findIndex((v) => v !== 0);
    const aOther = [0, 1, 2].filter((d) => d !== nAxis);
    for (let a = -nH; a <= nH; a++)
      for (let b = -nH; b <= nH; b++) {
        const p = [0, 0, 0];
        p[nAxis] = (n[nAxis] as number) * nH;
        p[aOther[0] as number] = a;
        p[aOther[1] as number] = b;
        out.push({ p: p as [number, number, number], n, c: sFace });
      }
  }
  return out;
}

/** Quarter turn right-handed about an axis. */
function rot(v: Vec, nAxis: Axis): Vec {
  const [x, y, z] = v;
  if (nAxis === 0) return [x, -z, y];
  if (nAxis === 1) return [z, y, -x];
  return [-y, x, z];
}

/** Layer coordinates of a depth range (0 = the face's outer layer). */
function depths(nSize: number, sFace: Face, nFrom: number, nTo: number): number[] {
  const nSide = M_SIDE[sFace][1];
  const out: number[] = [];
  for (let d = nFrom; d <= nTo; d++) out.push(nSide * (half(nSize) - d));
  return out;
}
/** Clockwise seen from the face is a negative turn about its outward axis. */
const turnOf = (sFace: Face, aLayers: number[], nQuarters: number): Turn => ({ nAxis: M_SIDE[sFace][0], aLayers, k: mod(-nQuarters * M_SIDE[sFace][1], 4) });

function parseToken(nSize: number, sToken: string): Turn | null {
  const nQ = (sMod: string) => (sMod === "'" ? -1 : sMod === "2" || sMod === "2'" ? 2 : 1);
  let m = /^(\d*)([URFDLB])w(2'|2|'|)$/.exec(sToken);
  if (m) {
    const nTo = (m[1] ? Number(m[1]) : 2) - 1;
    return nTo < nSize ? turnOf(m[2] as Face, depths(nSize, m[2] as Face, 0, nTo), nQ(m[3] as string)) : null;
  }
  m = /^(\d*)([URFDLB])(2'|2|'|)$/.exec(sToken);
  if (m) {
    const nDepth = (m[1] ? Number(m[1]) : 1) - 1;
    return nDepth < nSize ? turnOf(m[2] as Face, depths(nSize, m[2] as Face, nDepth, nDepth), nQ(m[3] as string)) : null;
  }
  m = /^([urfdlb])(2'|2|'|)$/.exec(sToken);
  if (m) {
    const sFace = (m[1] as string).toUpperCase() as Face;
    // SiGN: on a 3x3 r is Rw, on bigger cubes the second layer.
    return turnOf(sFace, nSize === 3 ? depths(nSize, sFace, 0, 1) : depths(nSize, sFace, 1, 1), nQ(m[2] as string));
  }
  m = /^([MES])(2'|2|'|)$/.exec(sToken);
  if (m && nSize % 2 === 1) return turnOf(({ M: "L", E: "D", S: "F" } as const)[m[1] as "M" | "E" | "S"], [0], nQ(m[2] as string));
  m = /^([xyz])(2'|2|'|)$/.exec(sToken);
  if (m) return turnOf(({ x: "R", y: "U", z: "F" } as const)[m[1] as "x" | "y" | "z"], depths(nSize, "R", 0, nSize - 1), nQ(m[2] as string));
  return null;
}

/** Turns of an algorithm, or the first token that is not a move. */
export function parseNxn(nSize: number, sAlg: string): { aTurns: Turn[] } | { sBad: string } {
  const aTurns: Turn[] = [];
  for (const sToken of sAlg
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[()[\]]/g, " ")
    .split(/\s+/)
    .filter(Boolean)) {
    const t = parseToken(nSize, sToken);
    if (!t) return { sBad: sToken };
    aTurns.push(t);
  }
  return { aTurns };
}

function apply(st: Sticker[], aTurns: readonly Turn[]): Sticker[] {
  for (const t of aTurns)
    for (let i = 0; i < t.k; i++)
      for (const s of st)
        if (t.aLayers.includes(s.p[t.nAxis])) {
          s.p = rot(s.p, t.nAxis);
          s.n = rot(s.n, t.nAxis);
        }
  return st;
}

const turnsOf = (nSize: number, sAlg: string): Turn[] => {
  const parsed = parseNxn(nSize, sAlg);
  return "aTurns" in parsed ? parsed.aTurns : [];
};
const invert = (a: readonly Turn[]): Turn[] => [...a].reverse().map((t) => ({ ...t, k: mod(-t.k, 4) }));

/** The case an algorithm solves: its inverse applied to a solved cube. */
export const nxnCase = (nSize: number, sAlg: string): NxnState => apply(solved(nSize), invert(turnsOf(nSize, sAlg)));
/** A move sequence applied to a solved cube. */
export const nxnAfter = (nSize: number, sAlg: string): NxnState => apply(solved(nSize), turnsOf(nSize, sAlg));

/** Which stickers have to be solved: all, or only some (OLL: the top colour on top, COLL: no top edge sides...). */
export type NxnGoal = "all" | "oll" | "coll" | "cmll";
const nonZero = (p: Vec) => p.filter((v) => v !== 0).length;

function goalSticker(goal: NxnGoal, nH: number, s: Sticker): boolean {
  if (goal === "oll") return s.p[1] < nH || s.n[1] === 1;
  if (goal === "coll") return !(s.p[1] === nH && nonZero(s.p) === 2 && s.n[1] !== 1);
  if (goal === "cmll") return (s.p[1] === nH && nonZero(s.p) === 3) || (s.p[0] !== 0 && s.p[1] < nH);
  return true;
}

function isSolved(st: readonly Sticker[], goal: NxnGoal, nH: number): boolean {
  const m = new Map<string, Face>();
  return st.every((s) => {
    if (!goalSticker(goal, nH, s)) return true;
    const sKey = s.n.join();
    const c = m.get(sKey);
    if (c === undefined) m.set(sKey, s.c);
    return c === undefined || c === s.c;
  });
}

/**
 * The U turn an algorithm needs in front to solve the case (for the goal; a U turn may be left after it), null
 * when it does not solve it; bD also allows D turns (2x2 sets, where the bottom can be turned too).
 */
export function nxnPre(nSize: number, st: NxnState, sAlg: string, goal: NxnGoal = "all", bD = false): string | null {
  const aTurns = turnsOf(nSize, sAlg);
  const aU = ["", "U", "U2", "U'"];
  const aD = bD ? ["", "D", "D2", "D'"] : [""];
  const nH = half(nSize);
  for (const sD of aD)
    for (const sU of aU) {
      const after = apply(
        st.map((s) => ({ ...s })),
        [...turnsOf(nSize, `${sU} ${sD}`), ...aTurns],
      );
      for (const sU2 of aU) for (const sD2 of aD) if (isSolved(apply(after.map((s) => ({ ...s })), turnsOf(nSize, `${sU2} ${sD2}`)), goal, nH)) return `${sU} ${sD}`.trim();
    }
  return null;
}

export const nxnSolves = (nSize: number, st: NxnState, sAlg: string, goal: NxnGoal = "all", bD = false): boolean => nxnPre(nSize, st, sAlg, goal, bD) !== null;

/** Solves the case as it is held, with nothing before or after it (a turned cube is fine). */
export const nxnSolvesExactly = (nSize: number, st: NxnState, sAlg: string): boolean =>
  isSolved(apply(st.map((s) => ({ ...s })), turnsOf(nSize, sAlg)), "all", half(nSize));

/** A face as seen from outside (U from above with B at the top), row by row: the colour letters. */
export function nxnFace(nSize: number, st: NxnState, sFace: Face): string {
  const M_VIEW: Record<Face, [Vec, Vec]> = {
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
  const nH = half(nSize);
  const [right, down] = M_VIEW[sFace];
  const n = M_NORMAL[sFace];
  const a = new Array<string>(nSize * nSize).fill("?");
  for (const s of st) {
    if (s.n.join() !== n.join()) continue;
    const nCol = Math.round(s.p[0] * right[0] + s.p[1] * right[1] + s.p[2] * right[2] + nH);
    const nRow = Math.round(s.p[0] * down[0] + s.p[1] * down[1] + s.p[2] * down[2] + nH);
    a[nRow * nSize + nCol] = s.c;
  }
  return a.join("");
}

// ---------- Set-up without rotations ----------

/** Name of a turn: by the outer face it touches (or R / U / F for inner layers only). */
function nameOf(nSize: number, t: Turn): string {
  const nH = half(nSize);
  const aFaces: Face[] = t.nAxis === 0 ? ["R", "L"] : t.nAxis === 1 ? ["U", "D"] : ["F", "B"];
  // The nearer face: L for layers left of the middle (2L, Lw), R for the middle and the right side.
  const sFace = t.aLayers.reduce((n, v) => n + v, 0) < 0 ? (aFaces[1] as Face) : (aFaces[0] as Face);
  const nSide = M_SIDE[sFace][1];
  const aDepths = t.aLayers.map((v) => nH - nSide * v).sort((a, b) => a - b);
  const nQuarters = mod(-t.k * nSide, 4);
  const sAmount = nQuarters === 1 ? "" : nQuarters === 2 ? "2" : "'";
  const nFirst = aDepths[0] as number;
  const nLast = aDepths[aDepths.length - 1] as number;
  // Notation only has outer blocks (R, Rw, 3Rw) and single inner layers (2R, 3R).
  let sMove: string;
  if (nLast === 0) sMove = sFace;
  else if (nFirst === 0) sMove = nLast === 1 ? `${sFace}w` : `${nLast + 1}${sFace}w`;
  else sMove = `${nFirst + 1}${sFace}`;
  return `${sMove}${sAmount}`;
}

/**
 * Turns without rotations that set up the case of an algorithm on a solved cube held as usual: the inverse
 * algorithm with every rotation carried to the end (where it no longer changes the case).
 */
export function nxnSetup(nSize: number, sAlg: string): string {
  // Where each axis of the cube points after the rotations so far: [axis, sign].
  let aMap: [Axis, 1 | -1][] = [
    [0, 1],
    [1, 1],
    [2, 1],
  ];
  const aOut: Turn[] = [];
  for (const t of invert(turnsOf(nSize, sAlg))) {
    if (t.k === 0) continue;
    if (t.aLayers.length === nSize) {
      aMap = aMap.map(([nAx, nSign]) => {
        let v: Vec = [nAx === 0 ? nSign : 0, nAx === 1 ? nSign : 0, nAx === 2 ? nSign : 0];
        for (let i = 0; i < t.k; i++) v = rot(v, t.nAxis);
        const nNew = v.findIndex((x) => x !== 0) as Axis;
        return [nNew, (v[nNew] as number) > 0 ? 1 : -1];
      });
      continue;
    }
    // A turn after the rotations is the same turn, before them, about the axis that now points there.
    const nFrom = aMap.findIndex(([nAx]) => nAx === t.nAxis) as Axis;
    const nSign = (aMap[nFrom] as [Axis, 1 | -1])[1];
    aOut.push({ nAxis: nFrom, aLayers: t.aLayers.map((v) => v * nSign), k: mod(t.k * nSign, 4) });
  }
  return aOut.map((t) => nameOf(nSize, t)).join(" ");
}
