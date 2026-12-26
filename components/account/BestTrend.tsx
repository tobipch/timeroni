import { formatStat } from "@/lib/stats/format";
import type { EventOverview } from "@/lib/stats/overview";
import type { Precision } from "@/lib/timer/time";

/** Grid steps in seconds (FMC: moves). */
const A_STEPS = [0.5, 1, 2, 5, 10, 20, 30, 60, 120, 300, 600];

const axisText = (nSeconds: number) => (nSeconds >= 60 ? `${Math.floor(nSeconds / 60)}:${String(nSeconds % 60).padStart(2, "0")}` : String(nSeconds));

/**
 * The best single as falling steps under the monthly mean. The lines are drawn in percent (no measuring),
 * the texts are HTML so they are not stretched.
 */
export function BestTrend({ event, sName, nDp }: { event: EventOverview; sName: string; nDp: Precision }) {
  const { aPbs, aMonthMeans, nFirstAt } = event;
  const nFrom = Math.min(nFirstAt, aPbs[0]?.nAt ?? nFirstAt);
  const nTo = Math.max(aMonthMeans.at(-1)?.nAt ?? nFrom, aPbs.at(-1)?.nAt ?? nFrom, nFrom + 1);
  const nTop = Math.max(...aMonthMeans.map((p) => p.nMs), aPbs.at(-1)?.nMs ?? 0) * 1.08 || 1;
  const x = (nAt: number) => ((Math.max(nAt, nFrom) - nFrom) / (nTo - nFrom)) * 100;
  const y = (nMs: number) => 100 - (Math.min(nMs, nTop) / nTop) * 100;
  const nStep = A_STEPS.find((n) => nTop / 1000 / n <= 5) ?? 1800;
  const aGrid = Array.from({ length: Math.floor(nTop / 1000 / nStep) + 1 }, (_, i) => i * nStep);
  const aYears = Array.from({ length: new Date(nTo).getFullYear() - new Date(nFrom).getFullYear() }, (_, i) => new Date(nFrom).getFullYear() + 1 + i);
  // The first results lie above the shown range: the line starts at its top edge.
  const sSteps = aPbs.map((p, i) => (i === 0 ? `M${x(p.nAt)} ${y(p.nMs)}` : `H${x(p.nAt)}V${y(p.nMs)}`)).join("");
  const nBest = aPbs.at(-1)?.nMs ?? 0;
  const nMean = aMonthMeans.at(-1)?.nMs ?? 0;
  return (
    <div
      role="img"
      aria-label={`${sName}: the best single fell from ${formatStat(aPbs[0]?.nMs, nDp, true)} to ${formatStat(nBest, nDp, true)}, the monthly mean is now ${formatStat(nMean, nDp)}`}
      className="pt-2 pr-1 pb-6 pl-10"
      data-testid="account-trend"
    >
      <div className="relative h-[190px] text-[13px] text-muted md:h-[220px]">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" fill="none" strokeLinejoin="round">
          {aGrid.map((n) => (
            <path key={n} d={`M0 ${y(n * 1000)}H100`} stroke="var(--color-surface-2)" vectorEffect="non-scaling-stroke" />
          ))}
          <path d={`M${aMonthMeans.map((p) => `${x(p.nAt)} ${y(p.nMs)}`).join("L")}`} stroke="var(--color-muted)" strokeWidth="2" opacity="0.7" vectorEffect="non-scaling-stroke" />
          <path d={`${sSteps}H100`} stroke="var(--color-accent-text)" strokeWidth="3" vectorEffect="non-scaling-stroke" />
        </svg>
        {aGrid.map((n) => (
          <span key={n} className="absolute right-full mr-2 -translate-y-1/2 leading-none tabular-nums" style={{ top: `${y(n * 1000)}%` }}>
            {axisText(n)}
          </span>
        ))}
        {aYears.map((n) => {
          const nLeft = x(new Date(n, 0, 1).getTime());
          return nLeft < 94 ? (
            <span key={n} className="absolute top-full mt-1.5 -translate-x-1/2 leading-none" style={{ left: `${nLeft}%` }}>
              {n}
            </span>
          ) : null;
        })}
        <span className="absolute right-0 mb-2 leading-none" style={{ bottom: `${100 - y(nMean)}%` }}>
          monthly mean
        </span>
        <span className="absolute right-0 mt-2 leading-none font-bold text-fg" style={{ top: `${y(nBest)}%` }}>
          best single
        </span>
      </div>
    </div>
  );
}
