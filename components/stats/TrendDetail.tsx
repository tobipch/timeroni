"use client";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { DNF } from "@/lib/stats/average";
import { formatMs } from "@/lib/timer/time";
import { nearestTrendIndex, smoothPath, trendScale, trendY, visibleTrendRange, zoomTrendInterval, type TrendPoint } from "@/lib/stats/charts";

const N_HEIGHT = 300;
const N_TOP = 12;
const N_BOTTOM = 12;
const N_PAD = 10;
const N_HOLD_MS = 250;
const N_SLOP_PX = 10;

interface Props {
  /** Oldest first. */
  aPoints: readonly TrendPoint[];
  /** Text of the card for each point: the time and when it was done. */
  aLabels: readonly { sTime: string; sWhen: string }[];
  onOpen: (nIndex: number) => void;
  /** FMC: the axis shows move counts. */
  bMoves?: boolean;
}

function MagnifierIcon({ bPlus }: { bPlus: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d={`M15.5 15.5L20 20M8 10.5h5${bPlus ? "M10.5 8v5" : ""}`} />
    </svg>
  );
}

/**
 * CubeTime's detailed time trend: every solve, scrolled sideways, zoomed with the magnifier buttons;
 * DNFs are crosses on grey segments. Press and hold (touch) or click (mouse) marks the nearest solve
 * and shows its card; the card opens the solve. Arrow keys / Enter do the same from the keyboard.
 * Only the visible part (plus a margin) is drawn, so long sessions stay fast.
 */
export function TrendDetail({ aPoints, aLabels, onOpen, bMoves = false }: Props) {
  const sId = useId().replace(/:/g, "");
  const elScroll = useRef<HTMLDivElement>(null);
  const [nInterval, setIntervalPx] = useState(30);
  const [view, setView] = useState({ nLeft: 0, nWidth: 0 });
  const [nSelected, setSelected] = useState<number | null>(null);
  const anchorRef = useRef<number | null>(null);
  const selectingRef = useRef(false);
  const scale = trendScale(aPoints);
  const nCount = aPoints.length;
  const nContentWidth = Math.max(0, nCount - 1) * nInterval + 2 * N_PAD;
  const nPlot = N_HEIGHT - N_TOP - N_BOTTOM;

  // Start at the newest solves; after a zoom keep the same solve in the middle.
  useLayoutEffect(() => {
    const el = elScroll.current;
    if (!el) return;
    const nAnchor = anchorRef.current;
    // A programmatic scroll: its scroll event (next frame) must not clear a selection made meanwhile.
    selectingRef.current = true;
    el.scrollLeft = nAnchor === null ? el.scrollWidth : N_PAD + nAnchor * nInterval - el.clientWidth / 2;
    const nRaf = requestAnimationFrame(() => (selectingRef.current = false));
    return () => cancelAnimationFrame(nRaf);
  }, [nInterval]);

  useEffect(() => {
    const el = elScroll.current;
    if (!el) return;
    let nRaf = 0;
    const update = () => {
      nRaf = 0;
      setView({ nLeft: el.scrollLeft, nWidth: el.clientWidth });
    };
    const onScroll = () => {
      // CubeTime hides the selection while scrolling.
      if (!selectingRef.current) setSelected(null);
      if (!nRaf) nRaf = requestAnimationFrame(update);
    };
    update();
    el.addEventListener("scroll", onScroll, { passive: true });
    // The sheet may not be laid out yet on the first render: follow the real width.
    const observer = new ResizeObserver(() => {
      if (!nRaf) nRaf = requestAnimationFrame(update);
    });
    observer.observe(el);
    return () => {
      if (nRaf) cancelAnimationFrame(nRaf);
      el.removeEventListener("scroll", onScroll);
      observer.disconnect();
    };
  }, []);

  // Touch: press and hold selects, then the finger moves the selection (the page must not scroll then).
  useEffect(() => {
    const el = elScroll.current;
    if (!el) return;
    let nTimer = 0;
    let nX0 = 0;
    let nY0 = 0;
    const indexAt = (nClientX: number) => nearestTrendIndex(nClientX - el.getBoundingClientRect().left + el.scrollLeft - N_PAD, nInterval, nCount);
    const onTouchStart = (e: TouchEvent) => {
      const touch = e.touches[0];
      if (!touch || e.touches.length > 1) return;
      nX0 = touch.clientX;
      nY0 = touch.clientY;
      nTimer = window.setTimeout(() => {
        selectingRef.current = true;
        setSelected(indexAt(nX0));
      }, N_HOLD_MS);
    };
    const onTouchMove = (e: TouchEvent) => {
      const touch = e.touches[0];
      if (!touch) return;
      if (selectingRef.current) {
        e.preventDefault();
        setSelected(indexAt(touch.clientX));
      } else if (Math.hypot(touch.clientX - nX0, touch.clientY - nY0) > N_SLOP_PX) window.clearTimeout(nTimer);
    };
    const onTouchEnd = () => {
      window.clearTimeout(nTimer);
      selectingRef.current = false;
    };
    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("touchend", onTouchEnd);
    el.addEventListener("touchcancel", onTouchEnd);
    return () => {
      window.clearTimeout(nTimer);
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", onTouchEnd);
      el.removeEventListener("touchcancel", onTouchEnd);
    };
  }, [nInterval, nCount]);

  if (!scale || nCount < 2) return <p className="py-10 text-center text-sm text-muted">not enough solves to display graph</p>;

  const { nStart, nEnd } = visibleTrendRange(Math.max(0, view.nLeft - N_PAD), view.nWidth || 400, nInterval, nCount);
  const x = (i: number) => N_PAD + i * nInterval;
  const y = (i: number) => N_TOP + trendY(aPoints[i] as TrendPoint, scale) * nPlot;
  const bDnf = (i: number) => (aPoints[i] as TrendPoint).nValue === DNF;
  const aRuns: [number, number][][] = [];
  const aGreySegments: number[] = [];
  let aRun: [number, number][] = [];
  for (let i = nStart; i <= nEnd; i++) {
    if (i > nStart && (bDnf(i) || bDnf(i - 1))) {
      aGreySegments.push(i);
      if (aRun.length > 1) aRuns.push(aRun);
      aRun = [];
    }
    if (!bDnf(i)) aRun.push([x(i), y(i)]);
  }
  if (aRun.length > 1) aRuns.push(aRun);
  // The gradient area follows the coloured runs only (DNF segments stay unfilled).
  const nBase = N_HEIGHT - N_BOTTOM;
  const aAreas = aRuns.map((run) => {
    const first = run[0] as [number, number];
    const last = run[run.length - 1] as [number, number];
    return `${smoothPath(run)} L${last[0]} ${nBase} L${first[0]} ${nBase} Z`;
  });
  const selected = nSelected === null ? null : { nIndex: nSelected, nX: x(nSelected), nY: y(nSelected), label: aLabels[nSelected] };

  const zoom = (bIn: boolean) => {
    const el = elScroll.current;
    anchorRef.current = el ? nearestTrendIndex(el.scrollLeft + el.clientWidth / 2 - N_PAD, nInterval, nCount) : null;
    setSelected(null);
    setIntervalPx(zoomTrendInterval(nInterval, bIn));
  };

  return (
    <div className="flex flex-col gap-2" data-testid="trend-detail">
      <div className="flex items-center gap-2">
        <button type="button" aria-label="Zoom out" disabled={nInterval <= 2} className="flex h-9 w-9 items-center justify-center rounded-md bg-surface-2 disabled:opacity-40" onClick={() => zoom(false)}>
          <MagnifierIcon bPlus={false} />
        </button>
        <button type="button" aria-label="Zoom in" disabled={nInterval >= 100} className="flex h-9 w-9 items-center justify-center rounded-md bg-surface-2 disabled:opacity-40" onClick={() => zoom(true)}>
          <MagnifierIcon bPlus />
        </button>
        <span className="ml-auto flex items-center gap-4 text-[11px]">
          <span className="flex items-center gap-1.5 text-accent-text">
            <span aria-hidden="true" className="h-0.5 w-6 rounded bg-accent" />
            time
          </span>
          <span className="flex items-center gap-1.5 text-muted">
            <span aria-hidden="true" className="font-bold">
              x
            </span>
            DNF
          </span>
        </span>
      </div>
      <div className="flex" style={{ height: N_HEIGHT }}>
        <div className="relative w-10 shrink-0 border-r border-muted/30 font-mono text-[10px] text-muted">
          {scale.aTicks.map((n, i) => (
            <span key={i} className="absolute right-1.5 -translate-y-1/2" style={{ top: N_TOP + (i / 5) * nPlot }}>
              {bMoves ? (n / 1000).toFixed(1) : formatMs(Math.round(n), 2)}
            </span>
          ))}
        </div>
        <div
          ref={elScroll}
          tabIndex={0}
          role="application"
          aria-label="Time trend of all solves. Arrow keys select a solve, Enter opens it."
          className="relative min-w-0 flex-1 overflow-x-auto overflow-y-hidden overscroll-x-contain"
          data-testid="trend-detail-scroll"
          onClick={(e) => {
            const el = elScroll.current;
            if (!el || e.target instanceof HTMLButtonElement) return;
            // Mouse: a click selects (touch uses press and hold; a plain tap clears, as in CubeTime).
            if ((e.nativeEvent as PointerEvent).pointerType === "touch") setSelected(null);
            else setSelected(nearestTrendIndex(e.clientX - el.getBoundingClientRect().left + el.scrollLeft - N_PAD, nInterval, nCount));
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
              e.preventDefault();
              const nNext = Math.min(nCount - 1, Math.max(0, (nSelected ?? nCount) + (e.key === "ArrowLeft" ? -1 : 1)));
              setSelected(nNext);
              const el = elScroll.current;
              if (el && (x(nNext) < el.scrollLeft || x(nNext) > el.scrollLeft + el.clientWidth)) {
                selectingRef.current = true;
                el.scrollLeft = x(nNext) - el.clientWidth / 2;
                requestAnimationFrame(() => (selectingRef.current = false));
              }
            } else if (e.key === "Enter" && nSelected !== null) onOpen(nSelected);
            else if (e.key === "Escape") setSelected(null);
          }}
        >
          <div style={{ width: nContentWidth, height: N_HEIGHT }} className="relative">
            <svg
              aria-hidden="true"
              className="absolute top-0"
              style={{ left: x(nStart) - N_PAD }}
              width={(nEnd - nStart) * nInterval + 2 * N_PAD}
              height={N_HEIGHT}
              viewBox={`${x(nStart) - N_PAD} 0 ${(nEnd - nStart) * nInterval + 2 * N_PAD} ${N_HEIGHT}`}
            >
              <defs>
                <linearGradient id={`${sId}-fill`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="var(--color-gradient-from)" stopOpacity="0.6" />
                  <stop offset="0.4" stopColor="var(--color-gradient-to)" stopOpacity="0.2" />
                  <stop offset="1" stopColor="var(--color-gradient-to)" stopOpacity="0.01" />
                </linearGradient>
              </defs>
              <line x1={x(nStart) - N_PAD} x2={x(nEnd) + N_PAD} y1={N_HEIGHT - N_BOTTOM + 0.5} y2={N_HEIGHT - N_BOTTOM + 0.5} stroke="var(--color-muted)" strokeOpacity="0.3" />
              {aAreas.map((sArea, k) => (
                <path key={`a${k}`} d={sArea} fill={`url(#${sId}-fill)`} />
              ))}
              {aGreySegments.map((i) => (
                <line key={`g${i}`} x1={x(i - 1)} y1={y(i - 1)} x2={x(i)} y2={y(i)} stroke="var(--color-muted)" strokeOpacity="0.35" strokeWidth="2" strokeLinecap="round" />
              ))}
              {aRuns.map((run, k) => (
                <path key={`r${k}`} d={smoothPath(run)} fill="none" stroke="var(--color-accent)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
              ))}
              {Array.from({ length: nEnd - nStart + 1 }, (_, k) => nStart + k)
                .filter(bDnf)
                .map((i) => (
                  <path key={`x${i}`} d={`M${x(i) - 4} ${y(i) - 4}L${x(i) + 4} ${y(i) + 4}M${x(i) + 4} ${y(i) - 4}L${x(i) - 4} ${y(i) + 4}`} stroke="var(--color-muted)" strokeWidth="2" strokeLinecap="round" data-testid="trend-dnf" />
                ))}
              {selected && <circle cx={selected.nX} cy={selected.nY} r="6" fill="var(--color-bg)" stroke={bDnf(selected.nIndex) ? "var(--color-muted)" : "var(--color-accent)"} strokeWidth="3" />}
            </svg>
            {selected?.label && (
              <button
                type="button"
                className="absolute z-10 flex w-[130px] flex-col items-start rounded-lg bg-surface px-3 py-2 text-left shadow-lg"
                style={{
                  left: Math.max(view.nLeft, Math.min(selected.nX - 65, view.nLeft + view.nWidth - 130)),
                  top: Math.max(0, selected.nY - 80),
                }}
                onClick={() => onOpen(selected.nIndex)}
                data-testid="trend-card"
              >
                <span className="font-mono text-lg font-semibold">{selected.label.sTime}</span>
                <span className="text-xs text-muted">{selected.label.sWhen}</span>
              </button>
            )}
          </div>
        </div>
      </div>
      <p className="sr-only-live" aria-live="polite">
        {selected?.label ? `Solve ${selected.nIndex + 1}: ${selected.label.sTime}, ${selected.label.sWhen}` : ""}
      </p>
    </div>
  );
}
