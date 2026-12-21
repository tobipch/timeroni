"use client";
import { formatBin, formatLegend, type Distribution } from "@/lib/stats/charts";
import { formatMs, type Precision } from "@/lib/timer/time";
import { S_GRADIENT } from "./StatsBlock";

const N_BAR_AREA = 200;

/**
 * CubeTime's time distribution: gradient bars (count above, start value below), "<" and ">" outlier
 * buckets at the ends, a dashed median line with its value.
 */
export function DistributionChart({ distribution, nDp, bGlow }: { distribution: Distribution; nDp: Precision; bGlow: boolean }) {
  const { aBars, nMedianMs, nFirstMs, nLastMs } = distribution;
  const nMax = Math.max(1, ...aBars.map((b) => b.nCount));
  // The median line sits between the first and last regular bin (bars 1 .. n-2 of n columns).
  const nColumns = aBars.length;
  const nFraction = nLastMs > nFirstMs ? (nMedianMs - nFirstMs) / (nLastMs - nFirstMs) : 0.5;
  const nMedianPct = ((1 + Math.min(1, Math.max(0, nFraction)) * (nColumns - 2)) / nColumns) * 100;
  // Bins under a second wide get a decimal, or labels like "11+" would repeat.
  const nWidth = (aBars[2]?.nFromMs ?? nLastMs) - (aBars[1]?.nFromMs ?? nFirstMs);
  const label = (kind: string, nMs: number) => (kind === "below" ? `<${formatLegend(nMs)}` : kind === "above" ? `>${formatLegend(nMs)}` : `${formatBin(nMs, nWidth)}+`);
  return (
    <figure className="relative flex flex-col" data-testid="time-distribution-chart">
      <p className="mb-2 text-[11px] font-bold">
        MEDIAN: <span className="font-mono font-semibold" data-testid="distribution-median">{formatMs(nMedianMs, nDp)}</span>
      </p>
      <div className="relative flex items-end justify-between" style={{ height: `${N_BAR_AREA + 18}px` }}>
        {[1, 2, 3, 4].map((i) => (
          <span key={i} aria-hidden="true" className="absolute inset-x-0 border-t border-dashed border-indent-0" style={{ bottom: `${(i / 4) * N_BAR_AREA}px` }} />
        ))}
        <span aria-hidden="true" className="absolute top-0 bottom-0 border-l-4 border-dashed border-fg" style={{ left: `${nMedianPct}%` }} />
        {aBars.map((bar, i) => (
          <div key={i} className="relative z-10 flex flex-1 flex-col items-center justify-end" data-testid="distribution-bar">
            <span className={`mb-1 font-mono text-[10px] font-semibold ${bGlow ? "[text-shadow:0_0_6px_var(--color-gradient-from)]" : ""}`}>{bar.nCount}</span>
            <span className={`w-1.5 rounded-full ${S_GRADIENT}`} style={{ height: `${Math.max(bar.nCount > 0 ? 6 : 0, (bar.nCount / nMax) * N_BAR_AREA)}px` }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between font-mono text-[9px] text-muted">
        {aBars.map((bar, i) => (
          <span key={i} className="flex-1 text-center">
            {label(bar.kind, bar.nFromMs)}
          </span>
        ))}
      </div>
    </figure>
  );
}
