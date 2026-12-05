"use client";
import { useId } from "react";
import { formatLegend, smoothPath, type Trend } from "@/lib/stats/charts";

const N_WIDTH = 1000;
const N_HEIGHT = 240;
const N_PAD = 8;

interface Props {
  trend: Trend;
  bGlow: boolean;
  bAnimate: boolean;
  /** Height of the plot in px (240 inline, more in the sheet). */
  nHeight?: number;
  /** FMC: the axis shows move counts. */
  bMoves?: boolean;
}

/**
 * CubeTime's time trend: smoothed line in the app gradient (optional glow and draw-in animation),
 * five axis values on the left, dashed grid lines, no x axis labels.
 */
export function TrendChart({ trend, bGlow, bAnimate, nHeight = N_HEIGHT, bMoves = false }: Props) {
  const sId = useId().replace(/:/g, "");
  const { aValues, aTicks } = trend;
  const nMin = aTicks[0] as number;
  const nMax = aTicks[4] as number;
  const nRange = nMax - nMin || 1;
  const y = (n: number) => N_PAD + (1 - (n - nMin) / nRange) * (N_HEIGHT - 2 * N_PAD);
  const aPoints = aValues.map((n, i) => [(i / (aValues.length - 1)) * N_WIDTH, y(n)] as const);
  const sPath = smoothPath(aPoints);
  return (
    <div className="flex gap-2" style={{ height: `${nHeight}px` }} data-testid="trend-chart">
      <div className="relative w-9 shrink-0 font-mono text-[10px] text-muted">
        {aTicks.map((n, i) => (
          <span key={i} className="absolute right-0 -translate-y-1/2" style={{ top: `${(y(n) / N_HEIGHT) * 100}%` }}>
            {bMoves ? String(Math.round(n / 1000)) : formatLegend(n)}
          </span>
        ))}
      </div>
      <svg viewBox={`0 0 ${N_WIDTH} ${N_HEIGHT}`} preserveAspectRatio="none" className="h-full min-w-0 flex-1 overflow-visible border-l border-muted/60" role="img" aria-label="Time trend">
        <defs>
          <linearGradient id={`${sId}-g`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="var(--color-gradient-from)" />
            <stop offset="1" stopColor="var(--color-gradient-to)" />
          </linearGradient>
          <filter id={`${sId}-glow`} x="-10%" y="-30%" width="120%" height="160%">
            <feGaussianBlur stdDeviation="10" />
          </filter>
        </defs>
        {aTicks.map((n, i) => (
          <line
            key={i}
            x1="0"
            x2={N_WIDTH}
            y1={y(n)}
            y2={y(n)}
            stroke="var(--color-indent-0)"
            strokeWidth="1"
            strokeDasharray={i === 0 ? undefined : "6 6"}
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {bGlow && <path d={sPath} fill="none" stroke={`url(#${sId}-g)`} strokeWidth="8" opacity="0.5" filter={`url(#${sId}-glow)`} vectorEffect="non-scaling-stroke" />}
        <path
          d={sPath}
          fill="none"
          stroke={`url(#${sId}-g)`}
          strokeWidth="3"
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
          pathLength={1}
          className={bAnimate ? "trend-draw" : undefined}
        />
      </svg>
    </div>
  );
}
