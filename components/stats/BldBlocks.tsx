import { monotonePath } from "@/lib/stats/charts";

const N_WIDTH = 300;
const N_HEIGHT = 90;

/**
 * Accuracy over the whole session (user request): the success rate of each 5 % of the attempts as one
 * point, 20 points across the width, joined by a smooth curve; 0-100 %, dashed line at 50 %.
 */
export function AccuracyChart({ aRates }: { aRates: readonly number[] }) {
  const y = (nRate: number) => N_HEIGHT - nRate * N_HEIGHT;
  const aPoints = aRates.map((nRate, i) => [(i * N_WIDTH) / Math.max(1, aRates.length - 1), y(nRate)] as const);
  return (
    <svg viewBox={`0 -4 ${N_WIDTH} ${N_HEIGHT + 8}`} preserveAspectRatio="none" className="mt-2 h-[98px] w-full" role="img" aria-label="Success rate over the session" data-testid="accuracy-chart">
      <line x1="0" x2={N_WIDTH} y1={y(0.5)} y2={y(0.5)} className="stroke-muted/40" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
      <path d={monotonePath(aPoints)} fill="none" className="stroke-ready" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
