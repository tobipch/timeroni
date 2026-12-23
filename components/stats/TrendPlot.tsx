"use client";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { DNF } from "@/lib/stats/average";
import { formatBin } from "@/lib/stats/charts";
import { axisMarks, axisTicks, fitMarks, mixFrames, type TrendFrame, type TrendMarks, type TrendRange } from "@/lib/stats/trendView";

/** An average line and how it looks (the largest window strongest). */
export interface PlotLine {
  sLabel: string;
  aValues: readonly (number | null)[];
  sColour: string;
  nWidth: number;
  nOpacity: number;
}

interface Props {
  aValues: readonly number[];
  aTimes?: readonly number[];
  marks?: TrendMarks;
  range: TrendRange;
  /** Where the chart goes; a change zooms there (bAnimate). */
  frame: TrendFrame;
  aLines: readonly PlotLine[];
  bSingles: boolean;
  /** Best result so far at every solve; null = line switched off. */
  aBest: readonly number[] | null;
  /** DNFs as ticks in a row of their own (BLD) instead of crosses at the top. */
  bDnfRow: boolean;
  bMoves: boolean;
  bAnimate: boolean;
  nMarker: number | null;
  sMarkerText: string;
  onMark: (nIndex: number) => void;
  onOpen: (nIndex: number) => void;
}

const N_ZOOM_MS = 550;
const N_AXIS_H = 20;
const N_DNF_ROW_H = 22;
const N_PAD = 7;
const N_CHAR_PX = 6.7;
const N_MAX_DOTS = 1500;
const N_MAX_LINE_POINTS = 700;
/** DNFs are drawn as crosses up to this many solves; beyond they would cover the top edge. */
const N_MAX_CROSSES = 200;

/** The frame to draw now: on the way to the target after a change (ease in and out). */
function useZoom(target: TrendFrame, bAnimate: boolean): TrendFrame {
  const [shown, setShown] = useState(target);
  const shownRef = useRef(target);
  useEffect(() => {
    const from = shownRef.current;
    const bSame = from.nA === target.nA && from.nB === target.nB && from.nLow === target.nLow && from.nHigh === target.nHigh;
    let nRaf = 0;
    if (!bAnimate || bSame) {
      shownRef.current = target;
      return;
    }
    const nStart = performance.now();
    const step = (nNow: number) => {
      const nT = Math.min(1, Math.max(0, (nNow - nStart) / N_ZOOM_MS));
      const nEased = nT < 0.5 ? 4 * nT ** 3 : 1 - (-2 * nT + 2) ** 3 / 2;
      shownRef.current = nT < 1 ? mixFrames(from, target, nEased) : target;
      setShown(shownRef.current);
      if (nT < 1) nRaf = requestAnimationFrame(step);
    };
    nRaf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(nRaf);
  }, [target, bAnimate]);
  return bAnimate ? shown : target;
}

/**
 * The chart of the big time trend: results as dots, averages as lines, the best single as steps. Finger,
 * mouse and arrow keys choose a solve (onMark); Enter opens it.
 */
export function TrendPlot({ aValues, aTimes, marks, range, frame: target, aLines, bSingles, aBest, bDnfRow, bMoves, bAnimate, nMarker, sMarkerText, onMark, onOpen }: Props) {
  const elBox = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ nW: 0, nH: 0 });
  useLayoutEffect(() => {
    const el = elBox.current;
    if (!el) return;
    const measure = () => setSize({ nW: el.clientWidth, nH: el.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const frame = useZoom(target, bAnimate);

  const nPlotH = Math.max(1, size.nH - N_AXIS_H - (bDnfRow ? N_DNF_ROW_H : 0));
  const nMaxTicks = Math.max(2, Math.floor(nPlotH / 34));
  const label = (n: number, nStep: number) => (bMoves ? String(Math.round(n / 1000)) : formatBin(n, nStep));
  // Room for the longest axis label of the target, so the plot does not jump sideways during a zoom.
  const nLeft = useMemo(() => {
    const { nStep, aTicks } = axisTicks(target.nLow, target.nHigh, nMaxTicks, bMoves);
    const nChars = Math.max(bDnfRow ? 3 : 2, ...aTicks.map((n) => (bMoves ? String(Math.round(n / 1000)) : formatBin(n, nStep)).length));
    return Math.ceil(nChars * N_CHAR_PX) + 10;
  }, [target, nMaxTicks, bMoves, bDnfRow]);
  const nPlotW = Math.max(1, size.nW - nLeft - 6);
  const nSpan = Math.max(1e-6, frame.nB - frame.nA);
  const x = (i: number) => nLeft + ((i - frame.nA) / nSpan) * nPlotW;
  const y = (n: number) => N_PAD + (1 - (Math.min(n, frame.nHigh) - frame.nLow) / (frame.nHigh - frame.nLow)) * (nPlotH - 2 * N_PAD);

  const nFirst = Math.max(0, Math.ceil(frame.nA - 1e-6));
  const nLast = Math.min(aValues.length - 1, Math.floor(frame.nB + 1e-6));
  const nVisible = nLast - nFirst + 1;
  // Without lines the results are the message (BLD, comp sim, few solves): accent instead of grey.
  const bDotsMain = aLines.length === 0 || nVisible < 60;
  const nDot = nVisible < 60 ? 7 : nVisible < 260 ? 5 : nVisible < 700 ? 3.6 : 2.4;

  const paths = useMemo(() => {
    const px = (i: number) => (nLeft + ((i - frame.nA) / nSpan) * nPlotW).toFixed(1);
    const py = (n: number) => (N_PAD + (1 - (Math.min(n, frame.nHigh) - frame.nLow) / (frame.nHigh - frame.nLow)) * (nPlotH - 2 * N_PAD)).toFixed(1);
    let sDots = "";
    let sDnfs = "";
    if (bSingles) {
      // Strides count from the start of the session, so the same solves stay drawn while zooming.
      const nStride = Math.max(1, Math.ceil(nVisible / N_MAX_DOTS));
      for (let i = Math.ceil(nFirst / nStride) * nStride; i <= nLast; i += nStride) {
        const n = aValues[i] as number;
        if (n !== DNF && (n <= frame.nHigh || nVisible < 700)) sDots += `M${px(i)} ${py(n)}h0`;
      }
    }
    if (bDnfRow || (bSingles && nVisible <= N_MAX_CROSSES)) {
      for (let i = nFirst; i <= nLast; i++) if (aValues[i] === DNF) sDnfs += bDnfRow ? `M${px(i)} ${nPlotH + 6}v11` : `M${Number(px(i)) - 3} ${N_PAD - 3}l6 6m0 -6l-6 6`;
    }
    let sSteps = "";
    if (aBest) {
      let nDrawn: number | null = null;
      for (let i = Math.max(0, Math.floor(frame.nA)); i <= nLast; i++) {
        const n = aBest[i] as number;
        if (n === DNF || n === nDrawn) continue;
        sSteps += nDrawn === null ? `M${px(i)} ${py(n)}` : `H${px(i)}V${py(n)}`;
        nDrawn = n;
      }
      if (sSteps) sSteps += `H${px(Math.min(aValues.length - 1, frame.nB))}`;
    }
    const nLineStride = Math.max(1, Math.floor(nVisible / N_MAX_LINE_POINTS));
    const aLinePaths = aLines.map((line) => {
      let sPath = "";
      let bPen = false;
      // One point beyond each edge (cut off by the clip path), so the line runs through to the edges.
      const nEnd = Math.min(aValues.length - 1, nLast + nLineStride);
      for (let i = Math.max(0, Math.floor((nFirst - 1) / nLineStride) * nLineStride); i <= nEnd; i += nLineStride) {
        const n = line.aValues[i];
        const bDraw = n !== null && n !== undefined && n !== DNF;
        if (bDraw) sPath += `${bPen ? "L" : "M"}${px(i)} ${py(n)}`;
        bPen = bDraw;
      }
      return sPath;
    });
    return { sDots, sDnfs, sSteps, aLinePaths };
  }, [aValues, aBest, aLines, bSingles, bDnfRow, frame, nFirst, nLast, nVisible, nLeft, nPlotW, nPlotH, nSpan]);

  const { nStep, aTicks } = axisTicks(frame.nLow, frame.nHigh, nMaxTicks, bMoves);
  const aLabels = fitMarks(axisMarks(marks, aTimes, { nFrom: nFirst, nTo: nLast }).map((m) => ({ nX: x(m.nIndex), sLabel: m.sLabel })), nLeft, size.nW);

  const markAt = (e: PointerEvent<HTMLDivElement>) => {
    const nX = e.clientX - e.currentTarget.getBoundingClientRect().left;
    const nIndex = Math.round(target.nA + ((nX - nLeft) / nPlotW) * (target.nB - target.nA));
    onMark(Math.min(range.nTo, Math.max(range.nFrom, nIndex)));
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const nPage = Math.max(1, Math.round((range.nTo - range.nFrom) / 10));
    const M_step: Record<string, number> = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -nPage, PageUp: nPage };
    if (e.key === "Enter" && nMarker !== null) onOpen(nMarker);
    else if (e.key === "Home") onMark(range.nFrom);
    else if (e.key === "End") onMark(range.nTo);
    else if (e.key in M_step) {
      const nBy = M_step[e.key] as number;
      // Without a marker the first step back starts at the newest solve.
      onMark(nMarker === null ? (nBy < 0 ? range.nTo : range.nFrom) : Math.min(range.nTo, Math.max(range.nFrom, nMarker + nBy)));
    } else return;
    e.preventDefault();
  };

  const nMarkerX = nMarker === null ? 0 : x(nMarker);
  const nMarkerValue = nMarker === null ? undefined : aValues[nMarker];
  return (
    <div
      ref={elBox}
      className="relative h-full w-full cursor-crosshair touch-none rounded select-none"
      role="slider"
      tabIndex={0}
      aria-label="Solve in the chart"
      aria-valuemin={range.nFrom + 1}
      aria-valuemax={range.nTo + 1}
      aria-valuenow={(nMarker ?? range.nTo) + 1}
      aria-valuetext={sMarkerText}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        markAt(e);
      }}
      onPointerMove={(e) => {
        if (e.pointerType === "mouse" || e.currentTarget.hasPointerCapture(e.pointerId)) markAt(e);
      }}
      onKeyDown={onKeyDown}
      data-testid="trend-plot"
    >
      {size.nW > 0 && (
        <svg width={size.nW} height={size.nH} className="block font-mono text-[11px]" aria-hidden="true">
          <defs>
            <clipPath id="trend-plot-clip">
              <rect x={nLeft} y="0" width={nPlotW} height={nPlotH} />
            </clipPath>
          </defs>
          {aTicks.map((n) => (
            <g key={n}>
              <line x1={nLeft} x2={nLeft + nPlotW} y1={y(n)} y2={y(n)} stroke="var(--color-muted)" strokeOpacity="0.25" />
              <text x={nLeft - 7} y={y(n) + 4} textAnchor="end" fill="var(--color-muted)">
                {label(n, nStep)}
              </text>
            </g>
          ))}
          {paths.sDots && (
            <path d={paths.sDots} stroke={bDotsMain ? "var(--color-gradient-from)" : "var(--color-muted)"} strokeOpacity={bDotsMain ? 0.95 : nVisible < 700 ? 0.6 : 0.45} strokeWidth={nDot} strokeLinecap="round" data-testid="trend-singles" />
          )}
          {paths.sDnfs && <path d={paths.sDnfs} fill="none" stroke="var(--color-muted)" strokeWidth={bDnfRow && nVisible > 150 ? 1.1 : 1.5} data-testid="trend-dnfs" />}
          {bDnfRow && (
            <text x={nLeft - 7} y={nPlotH + 15} textAnchor="end" fill="var(--color-muted)">
              DNF
            </text>
          )}
          <g clipPath="url(#trend-plot-clip)" fill="none" strokeLinejoin="round">
            {paths.sSteps && <path d={paths.sSteps} stroke="var(--color-pb-step)" strokeWidth="1.6" strokeDasharray="4 4" data-testid="trend-best" />}
            {aLines.map((line, i) => (
              <path key={line.sLabel} d={paths.aLinePaths[i]} stroke={line.sColour} strokeWidth={line.nWidth} strokeOpacity={line.nOpacity} data-testid={`trend-line-${line.sLabel}`} />
            ))}
          </g>
          {aLabels.map((m) => (
            <text key={`${m.nX}-${m.sLabel}`} x={m.nX} y={size.nH - 4} fill="var(--color-muted)">
              {m.sLabel}
            </text>
          ))}
          {nMarker !== null && (
            <g data-testid="trend-marker">
              <line x1={nMarkerX} x2={nMarkerX} y1="0" y2={size.nH - N_AXIS_H} stroke="var(--color-fg)" strokeWidth="1.2" />
              {aLines.map((line) => {
                const n = line.aValues[nMarker];
                return n === null || n === undefined || n === DNF ? null : <circle key={line.sLabel} cx={nMarkerX} cy={y(n)} r="5" fill={line.sColour} stroke="var(--color-surface)" strokeWidth="2" />;
              })}
              {nMarkerValue !== undefined && nMarkerValue !== DNF && <circle cx={nMarkerX} cy={y(nMarkerValue)} r="6" fill="var(--color-fg)" stroke="var(--color-surface)" strokeWidth="2" />}
            </g>
          )}
        </svg>
      )}
    </div>
  );
}
