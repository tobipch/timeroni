import { decodeState, topStickers, type Face, type TopStickers } from "@/lib/algs/cube";
import { A_PYRAMINX_SPOTS, netCorners } from "@/lib/algs/pyraminx";
import { pyraminxCaseStickers, type AlgCase, type AlgSet } from "@/lib/algs/sets";

/** Cube colours held yellow top, green front. */
const M_FACE_COLOUR: Record<Face, string> = {
  U: "#ffd500",
  F: "#00a650",
  R: "#ff7a1a",
  B: "#2b62e0",
  L: "#e0262f",
  D: "#f4f4f4",
};
const S_GREY = "#5b5b61";
/** Pyraminx faces (by the vertex they are opposite to): bottom yellow, front green, left red, right blue. */
const A_PYRA_COLOURS = ["#ffd500", "#00a650", "#e0262f", "#2b62e0"];

type Paint = (face: Face, bEdge: boolean) => string;

/** Top view of a 3x3 (nCells 3) or 2x2 (nCells 2) top layer with its side stickers. */
function TopView({ s, nCells, paint, nSize }: { s: TopStickers; nCells: 2 | 3; paint: Paint; nSize: number }) {
  const nCell = nCells === 3 ? 14 : 21;
  const nGap = 1.5;
  const nStrip = 5;
  const nOff = nStrip + 2;
  const pos = (i: number) => nOff + i * (nCell + nGap);
  const nFar = pos(nCells) - nGap + 2;
  // 2x2: the corners of the 3x3 view (rows / columns 0 and 2).
  const aIdx = nCells === 3 ? [0, 1, 2] : [0, 2];
  const bEdge = (i: number) => nCells === 3 && i === 1;
  return (
    <svg viewBox={`0 0 ${nFar + nStrip} ${nFar + nStrip}`} width={nSize} height={nSize} aria-hidden="true">
      {aIdx.flatMap((nRow, r) =>
        aIdx.map((nCol, c) => (
          <rect
            key={`t${r}${c}`}
            x={pos(c)}
            y={pos(r)}
            width={nCell}
            height={nCell}
            rx="2"
            fill={nRow === 1 && nCol === 1 ? M_FACE_COLOUR.U : paint(s.aTop[nRow]?.[nCol] as Face, bEdge(nRow) !== bEdge(nCol))}
          />
        )),
      )}
      {aIdx.map((n, i) => (
        <rect key={`b${i}`} x={pos(i)} y="0" width={nCell} height={nStrip} rx="1.5" fill={paint(s.B[n] as Face, bEdge(n))} />
      ))}
      {aIdx.map((n, i) => (
        <rect key={`f${i}`} x={pos(i)} y={nFar} width={nCell} height={nStrip} rx="1.5" fill={paint(s.F[n] as Face, bEdge(n))} />
      ))}
      {aIdx.map((n, i) => (
        <rect key={`l${i}`} x="0" y={pos(i)} width={nStrip} height={nCell} rx="1.5" fill={paint(s.L[n] as Face, bEdge(n))} />
      ))}
      {aIdx.map((n, i) => (
        <rect key={`r${i}`} x={nFar} y={pos(i)} width={nStrip} height={nCell} rx="1.5" fill={paint(s.R[n] as Face, bEdge(n))} />
      ))}
    </svg>
  );
}

/** Pyraminx net: front face in the middle, left, right and bottom faces around it. */
function PyraminxNet({ aStickers, nSize }: { aStickers: number[]; nSize: number }) {
  const nScale = 100;
  return (
    <svg viewBox="-52 -2 204 179" width={nSize} height={nSize} aria-hidden="true">
      {A_PYRAMINX_SPOTS.map((spot, i) => {
        const aCorners = netCorners(spot.nFace);
        const aPoints = spot.aTriangle.map((bary) => {
          const x = [0, 1, 2].reduce((n, k) => n + ((bary[k] as number) / 3) * (aCorners[k]?.[0] as number), 0);
          const y = [0, 1, 2].reduce((n, k) => n + ((bary[k] as number) / 3) * (aCorners[k]?.[1] as number), 0);
          return `${(x * nScale).toFixed(1)},${(y * nScale).toFixed(1)}`;
        });
        return <polygon key={i} points={aPoints.join(" ")} fill={A_PYRA_COLOURS[aStickers[i] ?? 0]} stroke="var(--color-bg, #000)" strokeWidth="2.2" strokeLinejoin="round" />;
      })}
    </svg>
  );
}

/**
 * The case as solvers see it: OLL in yellow / grey, CMLL with the top edges grey (they do not matter),
 * the other cube sets in full colour; Pyraminx as a net.
 */
export function CaseDiagram({ set, c, nSize = 64 }: { set: AlgSet; c: AlgCase; nSize?: number }) {
  if (set.puzzle === "pyram") return <PyraminxNet aStickers={pyraminxCaseStickers(c)} nSize={nSize} />;
  const s = topStickers(decodeState(c.sState));
  const paint: Paint =
    set.sId === "oll" ? (face) => (face === "U" ? M_FACE_COLOUR.U : S_GREY) : set.sId === "cmll" ? (face, bEdge) => (bEdge ? S_GREY : M_FACE_COLOUR[face]) : (face) => M_FACE_COLOUR[face];
  return <TopView s={s} nCells={set.puzzle === "222" ? 2 : 3} paint={paint} nSize={nSize} />;
}
