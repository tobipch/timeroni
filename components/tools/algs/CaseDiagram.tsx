import type { ReactNode } from "react";
import { barSide, topStickers, type Face, type TopStickers } from "@/lib/algs/cube";
import { ftoNet, type FtoFace } from "@/lib/algs/fto";
import { A_PYRAMINX_SPOTS, netCorners } from "@/lib/algs/pyraminx";
import { cubeCaseState, netCaseState, pyraminxCaseStickers, type AlgCase, type AlgSet } from "@/lib/algs/sets";
import { sq1Setup } from "@/lib/algs/sq1";
import { square1Layers, type Square1Polygon } from "@/lib/scramble/square1Image";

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

/** Top view of a 3x3 (nCells 3) or 2x2 (nCells 2) top layer with its side stickers; bar: a line along the side of the solved bottom pair (EG-1). */
function TopView({ s, nCells, paint, nSize, bar }: { s: TopStickers; nCells: 2 | 3; paint: Paint; nSize: number; bar: Face | null }) {
  const nCell = nCells === 3 ? 14 : 21;
  const nGap = 1.5;
  const nStrip = 5;
  const nOff = nStrip + 2;
  const pos = (i: number) => nOff + i * (nCell + nGap);
  const nFar = pos(nCells) - nGap + 2;
  // 2x2: the corners of the 3x3 view (rows / columns 0 and 2).
  const aIdx = nCells === 3 ? [0, 1, 2] : [0, 2];
  const bEdge = (i: number) => nCells === 3 && i === 1;
  const nEdge = nFar + nStrip;
  const nRoom = bar ? 5 : 0;
  const M_BAR: Partial<Record<Face, string>> = { B: `M7,-3H${nEdge - 7}`, F: `M7,${nEdge + 3}H${nEdge - 7}`, L: `M-3,7V${nEdge - 7}`, R: `M${nEdge + 3},7V${nEdge - 7}` };
  return (
    <svg viewBox={`${-nRoom} ${-nRoom} ${nEdge + 2 * nRoom} ${nEdge + 2 * nRoom}`} width={nSize} height={nSize} aria-hidden="true">
      {bar && <path d={M_BAR[bar]} stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />}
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

/** FTO colours (start orientation: U on top, F in front). */
const M_FTO_COLOUR: Record<FtoFace, string> = { U: "#ffd500", F: "#e0262f", R: "#00a650", L: "#8f5bd8", B: "#2b62e0", BR: "#ff7a1a", BL: "#f4f4f4", D: "#8e8e93" };
let aFtoNet: [number, number[]][] | null = null;

/** Cross net: U in the middle, B above, L left, R right, F below; side faces turned so their top touches U. */
function CrossNet({ nSize, face }: { nSize: number; face: (nFace: number, nSide: number) => ReactNode }) {
  const nSide = 20;
  const nGap = 2;
  const M_PLACE: Record<string, [number, number, number]> = { U: [1, 1, 0], F: [1, 2, 0], R: [2, 1, -90], B: [1, 0, 180], L: [0, 1, 90] };
  return (
    <svg viewBox={`0 0 ${3 * nSide + 2 * nGap} ${3 * nSide + 2 * nGap}`} width={nSize} height={nSize} aria-hidden="true">
      {(["U", "F", "R", "B", "L"] as const).map((sFace, i) => {
        const [nX, nY, nRot] = M_PLACE[sFace] as [number, number, number];
        return (
          <g key={sFace} transform={`translate(${nX * (nSide + nGap)} ${nY * (nSide + nGap)}) rotate(${nRot} ${nSide / 2} ${nSide / 2})`}>
            {face(i, nSide)}
          </g>
        );
      })}
    </svg>
  );
}

const colourOf = (sLetter: string | undefined) => M_FACE_COLOUR[(sLetter ?? "U") as Face] ?? S_GREY;

/** Skewb: each face as its centre square and four corner triangles. */
function SkewbNet({ sState, nSize }: { sState: string; nSize: number }) {
  return (
    <CrossNet
      nSize={nSize}
      face={(nFace, n) => {
        const a = sState.slice(nFace * 5, nFace * 5 + 5);
        const h = n / 2;
        const aTris = [`0,0 ${h},0 0,${h}`, `${h},0 ${n},0 ${n},${h}`, `0,${h} 0,${n} ${h},${n}`, `${n},${h} ${n},${n} ${h},${n}`];
        return (
          <>
            <polygon points={`${h},0 ${n},${h} ${h},${n} 0,${h}`} fill={colourOf(a[0])} stroke="var(--color-bg, #000)" strokeWidth="1" />
            {aTris.map((sPoints, i) => (
              <polygon key={i} points={sPoints} fill={colourOf(a[i + 1])} stroke="var(--color-bg, #000)" strokeWidth="1" />
            ))}
          </>
        );
      }}
    />
  );
}

/** 5x5: the five upper faces as grids. */
function BigCubeNet({ sState, nSize }: { sState: string; nSize: number }) {
  const aFaces = sState.split("|");
  return (
    <CrossNet
      nSize={nSize}
      face={(nFace, n) => {
        const s = aFaces[nFace] ?? "";
        const w = n / 5;
        return Array.from({ length: 25 }, (_, i) => (
          <rect key={i} x={(i % 5) * w + 0.3} y={Math.floor(i / 5) * w + 0.3} width={w - 0.6} height={w - 0.6} rx="0.6" fill={colourOf(s[i])} />
        ));
      }}
    />
  );
}

/** FTO: U with the three faces next to it and F below the front corner. */
function FtoNet({ sState, nSize }: { sState: string; nSize: number }) {
  aFtoNet ??= ftoNet();
  const aColours = sState.split(",") as FtoFace[];
  const aAll = aFtoNet.flatMap(([, a]) => a);
  const aX = aAll.filter((_, i) => i % 2 === 0);
  const aY = aAll.filter((_, i) => i % 2 === 1);
  const nX0 = Math.min(...aX);
  const nY0 = Math.min(...aY);
  const nW = Math.max(...aX) - nX0;
  const nH = Math.max(...aY) - nY0;
  const nM = 0.04;
  return (
    <svg viewBox={`${nX0 - nM} ${nY0 - nM} ${nW + 2 * nM} ${nH + 2 * nM}`} width={nSize} height={nSize} aria-hidden="true">
      {aFtoNet.map(([nSlot, aPoints]) => (
        <polygon key={nSlot} points={aPoints.join(" ")} fill={M_FTO_COLOUR[aColours[nSlot] ?? "D"] ?? S_GREY} stroke="var(--color-bg, #000)" strokeWidth="0.025" strokeLinejoin="round" />
      ))}
    </svg>
  );
}

/** One Square-1 layer as one path per colour (few elements: the picker shows many cases). */
function sq1Paths(aPolygons: readonly Square1Polygon[], nX: number, sSet: AlgSet["sId"]): ReactNode {
  const mPaths = new Map<string, string>();
  // EO: only which layer a piece belongs to; CP: only the corners.
  const colour = (p: Square1Polygon) => ((sSet === "sq1eo" && p.bSide) || (sSet === "sq1cp" && p.bEdge) ? S_GREY : p.sColour);
  for (const p of aPolygons) mPaths.set(colour(p), `${mPaths.get(colour(p)) ?? ""}M${p.aPoints.map(([x, y]) => `${x + nX},${y}`).join("L")}Z`);
  return [...mPaths].map(([sColour, d]) => <path key={sColour} d={d} fill={sColour} />);
}

/** Square-1: the top from above and, right of it, the bottom from below (front up), held as the algorithm starts. */
function Sq1Layers({ sSet, sAlg, bTopOnly, nSize }: { sSet: AlgSet["sId"]; sAlg: string; bTopOnly: boolean; nSize: number }) {
  const { aTop, aBottom } = square1Layers(sq1Setup(sAlg));
  const nHeight = bTopOnly ? nSize : Math.round(nSize * 0.76);
  const nWidth = bTopOnly ? 206 : 432;
  return (
    <svg viewBox={`-103 -103 ${nWidth} 206`} width={Math.round((nHeight * nWidth) / 206)} height={nHeight} stroke="#000" strokeWidth="5" strokeLinejoin="round" className="shrink-0" data-wide={!bTopOnly || undefined} aria-hidden="true">
      {sq1Paths(aTop, 0, sSet)}
      {!bTopOnly && <g>{sq1Paths(aBottom, 226, sSet)}</g>}
    </svg>
  );
}

/**
 * The case as solvers see it: OLL in yellow / grey, CMLL with the top edges grey (they do not matter),
 * the other cube sets in full colour; Pyraminx, Skewb, 5x5 and FTO as nets; Square-1 as both layers, turned
 * as the algorithm shown (sAlg) needs them. Every listed algorithm fits the picture; an own one turns it.
 */
function CaseLetters({ sText, nSize }: { sText: string; nSize: number }) {
  const nFont = Math.min(nSize * 0.52, (nSize * 1.5) / Math.max(1, sText.length));
  return (
    <span className="flex shrink-0 items-center justify-center leading-none font-bold whitespace-nowrap" style={{ minWidth: nSize, height: nSize * 0.72, fontSize: nFont }} aria-hidden="true">
      {sText}
    </span>
  );
}

export function CaseDiagram({ set, c, nSize = 64, sAlg = c.sAlg, bTopOnly = false }: { set: AlgSet; c: AlgCase; nSize?: number; sAlg?: string; bTopOnly?: boolean }) {
  // 3BLD: the letters are the case; the head of a folded row says all in its name.
  if (c.bld) return bTopOnly ? null : <CaseLetters sText={c.bld.sLetters} nSize={nSize} />;
  if (set.puzzle === "sq1") return <Sq1Layers sSet={set.sId} sAlg={sAlg} bTopOnly={bTopOnly} nSize={nSize} />;
  if (set.puzzle === "pyram") return <PyraminxNet aStickers={pyraminxCaseStickers(set, c, sAlg)} nSize={nSize} />;
  if (set.puzzle === "skewb") return <SkewbNet sState={netCaseState(set, c, sAlg)} nSize={nSize} />;
  if (set.puzzle === "555") return <BigCubeNet sState={netCaseState(set, c, sAlg)} nSize={nSize} />;
  if (set.puzzle === "fto") return <FtoNet sState={netCaseState(set, c, sAlg)} nSize={nSize} />;
  const state = cubeCaseState(set, c, sAlg);
  const s = topStickers(state);
  const paint: Paint =
    set.sId === "oll" ? (face) => (face === "U" ? M_FACE_COLOUR.U : S_GREY) : set.sId === "cmll" ? (face, bEdge) => (bEdge ? S_GREY : M_FACE_COLOUR[face]) : (face) => M_FACE_COLOUR[face];
  return <TopView s={s} nCells={set.puzzle === "222" ? 2 : 3} paint={paint} nSize={nSize} bar={set.sId === "eg1" ? barSide(state) : null} />;
}
