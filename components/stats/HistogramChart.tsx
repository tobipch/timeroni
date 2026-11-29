"use client";
import type { Histogram } from "@/lib/stats/histogram";
import { formatMs } from "@/lib/timer/time";

const N_HEIGHT = 140;

/** Time distribution as simple SVG bars. */
export function HistogramChart({ histogram }: { histogram: Histogram }) {
  const { aCounts, nStartMs, nBinMs, nDnf } = histogram;
  if (aCounts.length === 0) return <p className="text-sm text-muted">No finished solves yet.</p>;
  const nMax = Math.max(1, ...aCounts);
  const nBarWidth = 100 / aCounts.length;
  return (
    <figure className="flex flex-col gap-1" data-testid="histogram">
      <svg viewBox={`0 0 100 ${N_HEIGHT}`} preserveAspectRatio="none" className="h-36 w-full" role="img" aria-label="Time distribution">
        {aCounts.map((nCount, i) => {
          const nHeight = (nCount / nMax) * (N_HEIGHT - 4);
          return (
            <rect key={i} x={i * nBarWidth + 0.3} y={N_HEIGHT - nHeight} width={Math.max(0.4, nBarWidth - 0.6)} height={nHeight} className="fill-accent">
              <title>{`${formatMs(nStartMs + i * nBinMs, 2)} - ${formatMs(nStartMs + (i + 1) * nBinMs, 2)}: ${nCount}`}</title>
            </rect>
          );
        })}
      </svg>
      <figcaption className="flex justify-between text-xs text-muted">
        <span>{formatMs(nStartMs, 2)}</span>
        <span>
          bin {formatMs(nBinMs, 2)}
          {nDnf > 0 ? `, ${nDnf} DNF not shown` : ""}
        </span>
        <span>{formatMs(nStartMs + aCounts.length * nBinMs, 2)}</span>
      </figcaption>
    </figure>
  );
}
