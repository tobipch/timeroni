/**
 * Big-cube method types for 5x5x5, 6x6x6 and 7x7x7 (user request): scrambles that leave the pieces a step of
 * Yau, Redux or Hoya starts from solved. No browser-sized solver exists for big-cube states, so these are
 * random-move scrambles built from moves that keep those pieces (WCA notation: R, Rw, 3Rw):
 * - outer turns keep every center's colour (a face turn only spins its own center);
 * - a wide turn S, a few "triggers" P X P' (X a face turn on S's axis, P a turn of a side face) and S' again
 *   keep the centers too: P' undoes P on its face's centers, and X does not touch the side centers;
 * - Hoya: Rw F Rw' (and its mirrors) swaps strips between the F and D centers only, so the white (U), orange (L),
 *   red (R) and blue (B) centers stay;
 * - Yau last 8 edges: like Redux, but only D turns as X and quarter turns as P, which never move a U-layer edge
 *   for good, so the white cross on U stays.
 * tests/unit/bigCubeMethods.test.ts checks the kept pieces on an NxN sticker model and how well the rest mixes.
 */
export const A_BIG_METHOD_TYPES = ["yaul8e", "yaucross", "redges", "hoyacross"] as const;
export type BigMethodTypeId = (typeof A_BIG_METHOD_TYPES)[number];

type Face = "U" | "D" | "R" | "L" | "F" | "B";
/** A turn: face, layers from that face (1 = outer only, 2 = Rw, 3 = 3Rw) and quarter turns (1, 2, 3). */
interface Move {
  sFace: Face;
  nDepth: number;
  k: number;
}

const A_FACES: readonly Face[] = ["U", "D", "R", "L", "F", "B"];
const M_AXIS: Record<Face, number> = { U: 0, D: 0, R: 1, L: 1, F: 2, B: 2 };
const M_OPPOSITE: Record<Face, Face> = { U: "D", D: "U", R: "L", L: "R", F: "B", B: "F" };

const randInt = (n: number, rand: () => number) => Math.floor(rand() * n);
const pick = <T>(a: readonly T[], rand: () => number): T => a[randInt(a.length, rand)] as T;
const power = (rand: () => number) => 1 + randInt(3, rand);
const inverse = (m: Move): Move => ({ ...m, k: 4 - m.k });
const sides = (sAxisFace: Face) => A_FACES.filter((f) => M_AXIS[f] !== M_AXIS[sAxisFace]);

/** Wide depths of WCA scrambles: Rw on 5x5, up to 3Rw on 6x6 and 7x7. */
const wideDepths = (nSize: number) => Array.from({ length: Math.floor(nSize / 2) - 1 }, (_, i) => i + 2);

/** Moves after merging repeated turns of the same layers (R R -> R2, R R' -> nothing). */
function merged(aMoves: readonly Move[]): Move[] {
  const aOut: Move[] = [];
  for (const m of aMoves) {
    const prev = aOut[aOut.length - 1];
    if (prev && prev.sFace === m.sFace && prev.nDepth === m.nDepth) {
      prev.k = (prev.k + m.k) % 4;
      if (prev.k === 0) aOut.pop();
    } else aOut.push({ ...m });
  }
  return aOut;
}

const notation = (m: Move) => `${m.nDepth > 2 ? m.nDepth : ""}${m.sFace}${m.nDepth > 1 ? "w" : ""}${["", "", "2", "'"][m.k] as string}`;

/** A random outer or wide turn, not on the face of the previous turn. */
function freeTurn(aFaces: readonly Face[], aDepths: readonly number[], prev: Move | undefined, rand: () => number): Move {
  for (;;) {
    const sFace = pick(aFaces, rand);
    if (prev && prev.sFace === sFace) continue;
    return { sFace, nDepth: pick(aDepths, rand), k: power(rand) };
  }
}

/** P X P' with P a quarter (or any) turn of a side face of X's axis. */
function trigger(aX: readonly Face[], bQuarterP: boolean, rand: () => number): Move[] {
  const sX = pick(aX, rand);
  const p: Move = { sFace: pick(sides(sX), rand), nDepth: 1, k: bQuarterP ? pick([1, 3], rand) : power(rand) };
  return [p, { sFace: sX, nDepth: 1, k: power(rand) }, inverse(p)];
}

/** Yau cross edges: white (U) and yellow (D) centers solved: outer turns plus wide U and D turns. */
function yauCross(nSize: number, rand: () => number): Move[] {
  const aOut: Move[] = [];
  const nLength = 60 + 20 * (nSize - 5);
  while (aOut.length < nLength) {
    const prev = aOut[aOut.length - 1];
    const bWide = rand() < 0.4;
    aOut.push(bWide ? freeTurn(["U", "D"], wideDepths(nSize), prev, rand) : freeTurn(A_FACES, [1], prev, rand));
  }
  return aOut;
}

/** Redux edges (all centers solved) and Yau last 8 edges (centers and the white cross on U solved). */
function edgeSegments(nSize: number, bL8e: boolean, rand: () => number): Move[] {
  const aOut: Move[] = [];
  const nSegments = (bL8e ? 7 : 8) + 3 * (nSize - 5);
  for (let i = 0; i < nSegments; i++) {
    const sAxis: Face = bL8e ? "U" : pick(A_FACES, rand);
    const s: Move = { sFace: rand() < 0.5 ? sAxis : M_OPPOSITE[sAxis], nDepth: pick(wideDepths(nSize), rand), k: power(rand) };
    const aX: readonly Face[] = bL8e ? ["D"] : [sAxis, M_OPPOSITE[sAxis]];
    aOut.push(s, ...trigger(aX, bL8e, rand));
    if (rand() < 0.5) aOut.push(...trigger(aX, bL8e, rand));
    aOut.push(inverse(s));
    // Between segments: L8E keeps the cross, so only D turns and triggers; Redux any outer turn.
    if (bL8e) aOut.push(...(rand() < 0.5 ? [{ sFace: "D" as const, nDepth: 1, k: power(rand) }] : trigger(["D"], true, rand)));
    else aOut.push(freeTurn(A_FACES, [1], aOut[aOut.length - 1], rand));
  }
  return aOut;
}

/**
 * Hoya cross edges: white (U), orange (L), red (R) and blue (B) centers solved, the yellow (D) and green (F)
 * ones mixed. A wide R or L turn that carries a D strip to F, a turn of F, the wide turn back (or the
 * other way round with D); outer turns in between.
 */
function hoyaCross(nSize: number, rand: () => number): Move[] {
  const aOut: Move[] = [];
  const nLength = 60 + 20 * (nSize - 5);
  while (aOut.length < nLength) {
    if (rand() < 0.5) {
      aOut.push(freeTurn(A_FACES, [1], aOut[aOut.length - 1], rand));
      continue;
    }
    const sSide: Face = rand() < 0.5 ? "R" : "L";
    const nDepth = pick(wideDepths(nSize), rand);
    // Rw and Lw' carry D to F (then turn F); Rw' and Lw carry F to D (then turn D).
    const bToF = rand() < 0.5;
    const s: Move = { sFace: sSide, nDepth, k: (sSide === "R") === bToF ? 1 : 3 };
    aOut.push(s, { sFace: bToF ? "F" : "D", nDepth: 1, k: power(rand) }, inverse(s));
  }
  return aOut;
}

/** A scramble of a big-cube method type for an N x N x N cube (5, 6 or 7). */
export function bigMethodScramble(sId: BigMethodTypeId, nSize: number, rand: () => number = Math.random): string {
  const aMoves =
    sId === "yaucross" ? yauCross(nSize, rand) : sId === "hoyacross" ? hoyaCross(nSize, rand) : edgeSegments(nSize, sId === "yaul8e", rand);
  return merged(aMoves).map(notation).join(" ");
}
