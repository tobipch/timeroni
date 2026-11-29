"use client";
import { useEffect, useRef, useState } from "react";
import uPlot from "uplot";
import "uplot/dist/uPlot.min.css";
import { getDataStore } from "@/lib/data/client";
import { DNF } from "@/lib/stats/average";
import { formatMs } from "@/lib/timer/time";

interface Props {
  /** Effective times oldest first (Infinity = DNF). */
  aSingles: readonly number[];
  aAo5: readonly (number | null)[];
  aAo12: readonly (number | null)[];
  onSelect: (nIndex: number) => void;
}

const A_RANGES = [50, 100, 500, 1000] as const;
const N_HEIGHT = 260;

function toSeries(aValues: readonly (number | null)[]): (number | null)[] {
  return aValues.map((n) => (n === null || n === DNF ? null : n / 1000));
}

function cssVar(sName: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(sName).trim();
}

/**
 * Time graph: singles plus ao5 and ao12. Desktop: drag to zoom, double-click to reset.
 * Phones: range buttons. Tapping a point opens that solve. DNFs are gaps.
 */
export default function TimeGraph({ aSingles, aAo5, aAo12, onSelect }: Props) {
  const elContainer = useRef<HTMLDivElement>(null);
  const plotRef = useRef<uPlot | null>(null);
  const onSelectRef = useRef(onSelect);
  const [nRange, setRange] = useState<number | null>(null);
  const nCount = aSingles.length;

  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  useEffect(() => {
    const el = elContainer.current;
    if (!el) return;
    const sGrid = cssVar("--color-surface-2");
    const sMuted = cssVar("--color-muted");
    const axis = { stroke: sMuted, grid: { stroke: sGrid, width: 1 }, ticks: { stroke: sGrid, width: 1 } };
    const opts: uPlot.Options = {
      width: el.clientWidth,
      height: N_HEIGHT,
      // A single solve gives a zero-width x range, on which uPlot fails ("Invalid array length").
      scales: { x: { time: false, range: (_u, nMin, nMax) => (nMin === nMax ? [nMin - 1, nMax + 1] : [nMin, nMax]) } },
      legend: { show: true },
      cursor: { drag: { x: true, y: false }, points: { size: 6 } },
      axes: [
        { ...axis, values: (_u, aTicks) => aTicks.map((n) => String(Math.round(n))) },
        { ...axis, size: 60, values: (_u, aTicks) => aTicks.map((n) => formatMs(n * 1000)) },
      ],
      series: [
        { label: "#" },
        {
          label: "Single",
          stroke: sMuted,
          width: 1,
          points: { show: true, size: 3, fill: sMuted },
          value: (_u, n) => (n === null ? "-" : formatMs(n * 1000)),
        },
        { label: "ao5", stroke: cssVar("--color-accent"), width: 2, value: (_u, n) => (n === null ? "-" : formatMs(n * 1000)) },
        { label: "ao12", stroke: cssVar("--color-warn-12"), width: 2, value: (_u, n) => (n === null ? "-" : formatMs(n * 1000)) },
      ],
    };
    const aX = aSingles.map((_, i) => i + 1);
    let plot: uPlot;
    try {
      plot = new uPlot(opts, [aX, toSeries(aSingles), toSeries(aAo5), toSeries(aAo12)], el);
    } catch (error: unknown) {
      const sMessage = error instanceof Error ? error.message : String(error);
      getDataStore().logError("stats", `Time graph failed: ${sMessage}`);
      // Visible, but the rest of the stats page keeps working.
      el.textContent = "Graph unavailable.";
      el.setAttribute("role", "alert");
      return;
    }
    plotRef.current = plot;

    // A click (or tap) without dragging opens the solve under the cursor.
    let nDownX = 0;
    const onDown = (e: MouseEvent) => {
      nDownX = e.clientX;
    };
    const onClick = (e: MouseEvent) => {
      if (Math.abs(e.clientX - nDownX) > 5) return;
      const nLeft = e.clientX - plot.over.getBoundingClientRect().left;
      const nIndex = plot.posToIdx(nLeft);
      if (nIndex >= 0 && nIndex < aSingles.length) onSelectRef.current(nIndex);
    };
    plot.over.addEventListener("mousedown", onDown);
    plot.over.addEventListener("click", onClick);
    const observer = new ResizeObserver(() => plot.setSize({ width: el.clientWidth, height: N_HEIGHT }));
    observer.observe(el);
    return () => {
      observer.disconnect();
      plot.over.removeEventListener("mousedown", onDown);
      plot.over.removeEventListener("click", onClick);
      plot.destroy();
      plotRef.current = null;
    };
  }, [aSingles, aAo5, aAo12]);

  useEffect(() => {
    const plot = plotRef.current;
    if (!plot || nCount < 2) return;
    const nMin = nRange === null ? 1 : Math.max(1, nCount - nRange + 1);
    plot.setScale("x", { min: nMin, max: nCount });
  }, [nRange, nCount]);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Graph range">
        {[...A_RANGES.filter((n) => n < nCount), null].map((n) => (
          <button
            key={n ?? "all"}
            type="button"
            aria-pressed={nRange === n}
            className="rounded-md bg-surface-2 px-2 py-1 text-xs aria-pressed:bg-accent aria-pressed:text-white"
            onClick={() => setRange(n)}
          >
            {n === null ? "All" : `Last ${n}`}
          </button>
        ))}
      </div>
      <div ref={elContainer} className="w-full" data-testid="time-graph" />
    </div>
  );
}
