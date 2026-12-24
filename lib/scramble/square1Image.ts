/**
 * Square-1 scramble image as in CubeTime / TNoodle (user request with a screenshot): a net of the top layer
 * seen from above, the front of the middle layer, and the bottom layer seen from below (front at the top),
 * pieces as wedges with their side stickers, black outlines, TNoodle's colours (U yellow, F red, R green,
 * B orange, L blue, D white).
 *
 * Geometry from lib/scramble/square1.ts (units = cubing.js's wedges, 30 degrees each): top units turn
 * clockwise seen from above and the slice cuts between 11|0 (front, left of the centre) and 5|6 (back,
 * right of it), so top unit u starts at 15 + 30 (u - 6) degrees clockwise from the back. "/" swaps top 6-11
 * with bottom 12-17 by turning the right half about the left-right axis, so bottom unit 12 starts just
 * right of the front cut: bottom unit u starts at 345 + 30 (u - 12) degrees clockwise from the front, seen
 * from below. Pieces keep their sticker order (clockwise seen from outside) through every move.
 */
import { applySquare1, solvedSquare1 } from "./square1";

export interface Square1Polygon {
  aPoints: readonly (readonly [number, number])[];
  sColour: string;
  /** Of a layer's piece: an edge (else a corner), and a sticker on the side (else on the top / bottom). */
  bEdge?: boolean;
  bSide?: boolean;
}

type Side = "U" | "D" | "F" | "R" | "B" | "L";
const M_COLOURS: Record<Side, string> = { U: "#ffff00", D: "#ffffff", F: "#ff0000", R: "#00ff00", B: "#ff8000", L: "#0000ff" };

/** Outer half size of a layer, inner half size (end of the top / bottom stickers), tan 15 degrees. */
const N_OUTER = 100;
const N_INNER = 70;
const N_TAN = Math.tan(Math.PI / 12);
/** Gaps and height of the middle strip; the bottom layer's centre. */
const N_GAP = 25;
const N_MIDDLE = 30;
const N_BOTTOM_Y = N_OUTER + N_GAP + N_MIDDLE + N_GAP + N_OUTER;
/** Room for corners turned out of the square (their tips reach sqrt(2) times the half size). */
const N_MARGIN = 146;
export const S_SQUARE1_VIEWBOX = `${-N_MARGIN} ${-N_MARGIN} ${2 * N_MARGIN} ${N_BOTTOM_Y + 2 * N_MARGIN}`;

const unitStart = (u: number) => (u < 12 ? 15 + 30 * (u - 6) : 345 + 30 * (u - 12));
/** Side a unit of the solved puzzle faces: top seen from above (back up), bottom from below (front up). */
function solvedSide(u: number): Side {
  const nQuarter = Math.round((((unitStart(u) + 15) % 360) + 360) / 90) % 4;
  return ((u < 12 ? ["B", "R", "F", "L"] : ["F", "R", "B", "L"]) as Side[])[nQuarter] as Side;
}

/** Face colour and side colours (in unit order) of every piece, from the solved puzzle. */
const A_PIECES: readonly { sFace: Side; aSides: Side[] }[] = (() => {
  const { aUnits } = solvedSquare1();
  const aOut: { sFace: Side; aSides: Side[] }[] = [];
  aUnits.forEach((p, u) => {
    aOut[p] ??= { sFace: u < 12 ? "U" : "D", aSides: [] };
    (aOut[p] as { aSides: Side[] }).aSides.push(solvedSide(u));
  });
  return aOut;
})();

type Point = readonly [number, number];
/** Clockwise on screen (y down) by nDegrees, then moved to the layer's centre. */
function place(aPoints: readonly Point[], nDegrees: number, nCentreY: number): Point[] {
  const r = (nDegrees * Math.PI) / 180;
  const round = (n: number) => Math.round(n * 100) / 100;
  return aPoints.map(([x, y]) => [round(x * Math.cos(r) - y * Math.sin(r)), round(x * Math.sin(r) + y * Math.cos(r) + nCentreY)] as const);
}

const [H, h, t] = [N_OUTER, N_INNER, N_TAN];
/** An edge centred on the north, a corner from 15 to 75 degrees (tip north-east): face, then stickers. */
const EDGE: Point[][] = [
  [[0, 0], [-h * t, -h], [h * t, -h]],
  [[-h * t, -h], [h * t, -h], [H * t, -H], [-H * t, -H]],
];
const CORNER: Point[][] = [
  [[0, 0], [h * t, -h], [h, -h], [h, -h * t]],
  [[h * t, -h], [h, -h], [H, -H], [H * t, -H]],
  [[h, -h], [h, -h * t], [H, -H * t], [H, -H]],
];

/** Polygons of one layer, centred at x = 0 and nCentreY. */
function layerPolygons(aUnits: readonly number[], bBottom: boolean, nCentreY: number): Square1Polygon[] {
  const aOut: Square1Polygon[] = [];
  for (let u = bBottom ? 12 : 0; u < (bBottom ? 24 : 12); u++) {
    const p = aUnits[u] as number;
    const nPrevUnit = u < 12 ? (u + 11) % 12 : 12 + ((u - 1) % 12);
    if (aUnits[nPrevUnit] === p) continue;
    const piece = A_PIECES[p] as (typeof A_PIECES)[number];
    const bCorner = piece.aSides.length === 2;
    const nTurn = unitStart(u) - (bCorner ? 15 : -15);
    (bCorner ? CORNER : EDGE).forEach((a, i) => {
      aOut.push({ aPoints: place(a, nTurn, nCentreY), sColour: M_COLOURS[i === 0 ? piece.sFace : (piece.aSides[i - 1] as Side)], bEdge: !bCorner, bSide: i > 0 });
    });
  }
  return aOut;
}

/** Top (seen from above) and bottom (from below, front up), each around 0, 0 and N_OUTER to every side (Alg Trainer). */
export function square1Layers(sScramble: string): { aTop: Square1Polygon[]; aBottom: Square1Polygon[] } {
  const { aUnits } = applySquare1(solvedSquare1(), sScramble);
  return { aTop: layerPolygons(aUnits, false, 0), aBottom: layerPolygons(aUnits, true, 0) };
}

/** Polygons of the puzzle after a scramble (throws on an illegal slash, as applySquare1). */
export function square1Polygons(sScramble: string): Square1Polygon[] {
  const { aUnits, nMiddle } = applySquare1(solvedSquare1(), sScramble);
  const aOut: Square1Polygon[] = [];
  // Middle layer front: the cut sits tan 15 left of the centre; flipped, the right part shows the back.
  const nCut = -H * t;
  const nTop = H + N_GAP;
  const strip = (x0: number, x1: number): Point[] => [[x0, nTop], [x1, nTop], [x1, nTop + N_MIDDLE], [x0, nTop + N_MIDDLE]];
  aOut.push({ aPoints: strip(-H, nCut), sColour: M_COLOURS.F });
  aOut.push(nMiddle === 0 ? { aPoints: strip(nCut, H), sColour: M_COLOURS.F } : { aPoints: strip(nCut, nCut + H + nCut), sColour: M_COLOURS.B });
  return [...aOut, ...layerPolygons(aUnits, false, 0), ...layerPolygons(aUnits, true, N_BOTTOM_Y)];
}
