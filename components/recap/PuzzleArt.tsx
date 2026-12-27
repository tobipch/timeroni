import type { ReactNode } from "react";
import type { EventId } from "@/lib/scramble/events";

/*
 * Solved puzzles for the recap (own drawings, approved prototype 2026-12-27) in a box from -100 to 100, in the
 * colours of the scramble pictures (cubing.js): white on top, green in front, red on the right; Square-1 yellow
 * on top; Megaminx white with blue, red, green, purple and yellow around it.
 */

type Point = readonly [number, number];
interface Piece {
  /** Corners in face coordinates (0..1) and how much of the piece is sticker. */
  a: readonly Point[];
  nKeep?: number;
}

const S_FRAME = "#0c0d0f";
const S_WHITE = "#f7f7f3";
const S_YELLOW = "#ffd60a";
const S_GREEN = "#0b9a4e";
const S_BLUE = "#1c58cc";
const S_RED = "#d0142f";

const iso = (x: number, y: number, z: number): Point => [(x - y) * 78, (x + y) * 45 - z * 90];
const mix = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const centre = (a: readonly Point[]): Point => [a.reduce((n, p) => n + p[0], 0) / a.length, a.reduce((n, p) => n + p[1], 0) / a.length];
const shrink = (a: readonly Point[], nKeep: number): Point[] => a.map((p) => mix(centre(a), p, nKeep));

function Shape({ a, sFill, nWidth = 2 }: { a: readonly Point[]; sFill: string; nWidth?: number }) {
  return <polygon points={a.map((p) => p.map((n) => n.toFixed(1)).join()).join(" ")} fill={sFill} stroke={sFill} strokeWidth={nWidth} strokeLinejoin="round" />;
}

/** Top, left and right face of a cube seen from a corner. */
const A_FACES: readonly ((u: number, v: number) => Point)[] = [(u, v) => iso(u, v, 1), (u, v) => iso(u, 1, 1 - v), (u, v) => iso(1, 1 - u, 1 - v)];
const A_HULL = [iso(0, 0, 1), iso(1, 0, 1), iso(1, 0, 0), iso(1, 1, 0), iso(0, 1, 0), iso(0, 1, 1)];

function Faces({ aFaces, aColours }: { aFaces: readonly (readonly Piece[])[]; aColours: readonly string[] }) {
  return (
    <>
      <Shape a={A_HULL} sFill={S_FRAME} nWidth={9} />
      {A_FACES.map((onFace, nFace) => aFaces[nFace]?.map((piece, i) => <Shape key={`${nFace}-${i}`} a={shrink(piece.a.map(([u, v]) => onFace(u, v)), piece.nKeep ?? 0.88)} sFill={aColours[nFace] ?? S_WHITE} />))}
    </>
  );
}

const A_CUBE_COLOURS = [S_WHITE, S_GREEN, S_RED];
function Cube({ nLayers }: { nLayers: number }) {
  const n = 1 / nLayers;
  const aPieces = Array.from({ length: nLayers * nLayers }, (_, i): Piece => {
    const u = (i % nLayers) * n;
    const v = Math.floor(i / nLayers) * n;
    return { a: [[u, v], [u + n, v], [u + n, v + n], [u, v + n]], nKeep: 1 - 0.102 * Math.sqrt(nLayers / 2) };
  });
  return <Faces aFaces={[aPieces, aPieces, aPieces]} aColours={A_CUBE_COLOURS} />;
}

const A_SKEWB: Piece[] = [
  { a: [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]], nKeep: 0.84 },
  { a: [[0, 0], [0.5, 0], [0, 0.5]], nKeep: 0.84 },
  { a: [[1, 0], [1, 0.5], [0.5, 0]], nKeep: 0.84 },
  { a: [[1, 1], [0.5, 1], [1, 0.5]], nKeep: 0.84 },
  { a: [[0, 1], [0, 0.5], [0.5, 1]], nKeep: 0.84 },
];

function squareOne(): (readonly Piece[])[] {
  const n = 0.5 * Math.tan(Math.PI / 12);
  const c: Point = [0.5, 0.5];
  const aEdges: [Point, Point][] = [[[0.5 - n, 0], [0.5 + n, 0]], [[1, 0.5 - n], [1, 0.5 + n]], [[0.5 + n, 1], [0.5 - n, 1]], [[0, 0.5 + n], [0, 0.5 - n]]];
  const aCorners: Point[] = [[1, 0], [1, 1], [0, 1], [0, 0]];
  const aTop = aEdges.flatMap(([from, to], i): Piece[] => [
    { a: [c, from, to], nKeep: 0.8 },
    { a: [c, to, aCorners[i] as Point, (aEdges[(i + 1) % 4] as [Point, Point])[0]] },
  ]);
  const layer = (nFrom: number, nTo: number, aCuts: readonly number[]): Piece[] =>
    aCuts.slice(1).map((nCut, i) => ({ a: [[aCuts[i] as number, nFrom], [nCut, nFrom], [nCut, nTo], [aCuts[i] as number, nTo]], nKeep: 0.86 }));
  const aOuter = [0, 0.5 - n, 0.5 + n, 1];
  const aSide = [...layer(0, 0.34, aOuter), ...layer(0.34, 0.66, [0, 0.5 - n, 1]), ...layer(0.66, 1, aOuter)];
  return [aTop, aSide, aSide];
}

/** One face of a Pyraminx: three rows of triangles from the tip a. */
function Triangles({ a, b, c, sFill }: { a: Point; b: Point; c: Point; sFill: string }) {
  const at = (nRow: number, n: number): Point => (nRow === 0 ? a : mix(mix(a, b, nRow / 3), mix(a, c, nRow / 3), n / nRow));
  const aShapes: Point[][] = [];
  for (let nRow = 0; nRow < 3; nRow++) {
    for (let n = 0; n <= nRow; n++) {
      aShapes.push([at(nRow, n), at(nRow + 1, n), at(nRow + 1, n + 1)]);
      if (n < nRow) aShapes.push([at(nRow, n), at(nRow, n + 1), at(nRow + 1, n + 1)]);
    }
  }
  return aShapes.map((s, i) => <Shape key={i} a={shrink(s, 0.82)} sFill={sFill} />);
}

function Pyraminx() {
  const a: Point = [8, -98];
  const b: Point = [-96, 58];
  const c: Point = [42, 88];
  const d: Point = [98, 34];
  return (
    <>
      <Shape a={[a, b, c, d]} sFill={S_FRAME} nWidth={9} />
      <Triangles a={a} b={b} c={c} sFill={S_GREEN} />
      <Triangles a={a} b={c} c={d} sFill={S_BLUE} />
    </>
  );
}

const ngon = (n: number, nR: number): Point[] => Array.from({ length: n }, (_, i) => [nR * Math.sin((i * 2 * Math.PI) / n), -nR * Math.cos((i * 2 * Math.PI) / n)]);

/** One Megaminx face: the centre, five corners, five edges. */
function MegaminxFace({ a, sFill }: { a: readonly Point[]; sFill: string }) {
  const c = centre(a);
  const at = (i: number) => a[(i + 5) % 5] as Point;
  const inner = (i: number) => mix(at(i), c, 0.5);
  const nCut = 0.36;
  return (
    <>
      <Shape a={shrink([0, 1, 2, 3, 4].map(inner), 0.9)} sFill={sFill} />
      {a.map((p, i) => (
        <g key={i}>
          <Shape a={shrink([p, mix(p, at(i + 1), nCut), inner(i), mix(p, at(i - 1), nCut)], 0.84)} sFill={sFill} />
          <Shape a={shrink([mix(p, at(i + 1), nCut), mix(at(i + 1), p, nCut), inner(i + 1), inner(i)], 0.84)} sFill={sFill} />
        </g>
      ))}
    </>
  );
}

/** Behind the edge a-b, foreshortened: the neighbour faces around the top one. */
function mirror(p: Point, a: Point, b: Point): Point {
  const nX = b[0] - a[0];
  const nY = b[1] - a[1];
  const t = ((p[0] - a[0]) * nX + (p[1] - a[1]) * nY) / (nX * nX + nY * nY);
  const foot: Point = [a[0] + nX * t, a[1] + nY * t];
  return mix(foot, p, -0.52);
}

/** Clockwise from the upper right: BR blue, R red, F green, L purple, BL yellow. */
const A_MEGAMINX = ["#1f3fd6", S_RED, "#0a7a2c", "#7a1fc0", "#f5e000"];
function Megaminx() {
  const aTop = ngon(5, 54);
  return (
    <>
      <Shape a={ngon(10, 96)} sFill={S_FRAME} nWidth={8} />
      {aTop.map((a, i) => {
        const b = aTop[(i + 1) % 5] as Point;
        return <MegaminxFace key={i} a={[a, b, ...[1, 2, 3].map((n) => mirror(aTop[(i + 1 + n) % 5] as Point, a, b))]} sFill={A_MEGAMINX[i] ?? S_WHITE} />;
      })}
      <MegaminxFace a={aTop} sFill={S_WHITE} />
    </>
  );
}

const S_CLOCK = "#12336a";
function Clock() {
  const aCorners: Point[] = [[-52, -52], [52, -52], [-52, 52], [52, 52]];
  const a = [-49, 0, 49];
  const aPins = [-24.5, 24.5];
  return (
    <>
      {aCorners.map(([x, y], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r="42" fill={S_FRAME} />
          <circle cx={x} cy={y} r="35" fill={S_CLOCK} />
        </g>
      ))}
      <circle r="90" fill={S_FRAME} />
      <circle r="83" fill={S_CLOCK} />
      {a.flatMap((y) =>
        a.map((x) => (
          <g key={`${x} ${y}`} transform={`translate(${x} ${y})`}>
            <circle r="21" fill="#cfe0f2" />
            <path d="M0-17L5 3H-5Z" fill={S_RED} />
            <circle r="4.5" fill={S_YELLOW} />
          </g>
        )),
      )}
      {aPins.flatMap((y) => aPins.map((x) => <circle key={`${x} ${y}`} cx={x} cy={y} r="6.5" fill="#5f86b8" />))}
    </>
  );
}

function Blindfold() {
  return (
    <>
      <path d="M-90-24C-60 16-30 26 0 28S62 14 90-24L90 8C62 48 30 60 0 62S-62 46-90 8Z" fill="#17181b" />
      <path d="M84-6l26-14-6 22 10 16-30-6z" fill="#17181b" />
    </>
  );
}

/** FTO: the four faces around one corner, in the colours of the scramble picture's front. */
function Fto() {
  const c: Point = [0, 0];
  const aOuter: Point[] = [[-94, -94], [94, -94], [94, 94], [-94, 94]];
  const aColours = [S_WHITE, S_GREEN, S_RED, "#7a1fc0"];
  return (
    <>
      <Shape a={aOuter} sFill={S_FRAME} nWidth={9} />
      {aOuter.map((p, i) => (
        <Triangles key={i} a={c} b={p} c={aOuter[(i + 1) % 4] as Point} sFill={aColours[i] ?? S_WHITE} />
      ))}
    </>
  );
}

const M_LAYERS: Partial<Record<EventId, number>> = { "222": 2, "444": 4, "555": 5, "666": 6, "777": 7, "444bf": 4, "555bf": 5 };

/** The puzzle of an event as an SVG group; OH, FMC and relays show the 3x3, blind events a blindfold. */
export function PuzzleArt({ event, sTransform }: { event: EventId; sTransform?: string }) {
  let puzzle: ReactNode;
  switch (event) {
    case "pyram":
      puzzle = <Pyraminx />;
      break;
    case "minx":
      puzzle = <Megaminx />;
      break;
    case "skewb":
      puzzle = <Faces aFaces={[A_SKEWB, A_SKEWB, A_SKEWB]} aColours={A_CUBE_COLOURS} />;
      break;
    case "sq1":
      puzzle = <Faces aFaces={squareOne()} aColours={[S_YELLOW, S_RED, S_GREEN]} />;
      break;
    case "clock":
      puzzle = <Clock />;
      break;
    case "fto":
      puzzle = <Fto />;
      break;
    default:
      puzzle = <Cube nLayers={M_LAYERS[event] ?? 3} />;
  }
  return (
    <g transform={sTransform}>
      {puzzle}
      {event.endsWith("bf") && <Blindfold />}
    </g>
  );
}
