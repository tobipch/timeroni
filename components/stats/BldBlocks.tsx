import { monotonePath } from "@/lib/stats/charts";

/** Success ring (user choice "C"): share of successful attempts of the session, count and mean below. */
export function SuccessRing({ nSuccess, nTotal }: { nSuccess: number; nTotal: number }) {
  const nRate = nTotal === 0 ? 0 : nSuccess / nTotal;
  const nRadius = 26;
  const nCircumference = 2 * Math.PI * nRadius;
  return (
    <div className="mt-2.5 flex items-center gap-3" data-testid="success-ring">
      <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true" className="shrink-0">
        <circle cx="32" cy="32" r={nRadius} fill="none" className="stroke-holding/25" strokeWidth="7" />
        {nSuccess > 0 && (
          <circle
            cx="32"
            cy="32"
            r={nRadius}
            fill="none"
            className="stroke-ready"
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={`${nCircumference * nRate} ${nCircumference}`}
            transform="rotate(-90 32 32)"
          />
        )}
      </svg>
      <div className="min-w-0">
        <p className="font-mono text-[26px] leading-tight font-bold" data-testid="success-rate">
          {nTotal === 0 ? "-" : `${Math.round(nRate * 100)}%`}
        </p>
        <p className="font-mono text-[13px] text-muted" data-testid="success-count">
          {nSuccess} / {nTotal}
        </p>
      </div>
    </div>
  );
}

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
