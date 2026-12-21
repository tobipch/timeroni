"use client";
import { useId, useMemo, useState } from "react";
import { distribution, formatLegend, overviewTrend, type OverviewPoint, type TrendWindow } from "@/lib/stats/charts";
import type { Precision } from "@/lib/timer/time";
import { DistributionChart } from "./DistributionChart";
import { NotEnough, StatsBlock } from "./StatsBlock";

const N_WIDTH = 1000;
const N_HEIGHT = 200;
const N_PAD = 6;
/** Line styles from the largest window down: the smaller (noisier) windows recede. */
const A_LINE_STYLES = [
  { nWidth: 2.6, nOpacity: 1 },
  { nWidth: 1.8, nOpacity: 0.55 },
  { nWidth: 1.4, nOpacity: 0.3 },
] as const;

interface Props {
  /** Effective values oldest first, DNF included (comp sim: the round results). */
  aValues: readonly number[];
  /** Creation times parallel to aValues (year labels); omitted for comp sim rounds. */
  aTimes?: readonly number[];
  /** The session's Ao / Mo stats in the user's order (BLD and comp sim: none, singles only). */
  aWindows: readonly TrendWindow[];
  nDp: Precision;
  bGlow: boolean;
  bAnimate: boolean;
  /** Opens the detailed "Time Trend" sheet. */
  onOpen: () => void;
}

/**
 * Year labels at the first solve of each year when the session spans more than one, else none. A label
 * closer than 12 % of the axis to the previous one replaces it (a few solves in late December).
 */
function yearMarks(aTimes: readonly number[] | undefined): { nIndex: number; sLabel: string }[] {
  if (!aTimes || aTimes.length < 2) return [];
  const aMarks: { nIndex: number; sLabel: string }[] = [];
  const nMinGap = aTimes.length * 0.12;
  let nYear = -1;
  aTimes.forEach((nMs, nIndex) => {
    const nThis = new Date(nMs).getFullYear();
    if (nThis !== nYear) {
      nYear = nThis;
      const previous = aMarks[aMarks.length - 1];
      if (previous && nIndex - previous.nIndex < nMinGap) aMarks.pop();
      aMarks.push({ nIndex, sLabel: String(nThis) });
    }
  });
  return aMarks.length > 1 ? aMarks : [];
}

/**
 * TIME TREND (user choice "A" in the Stats redesign, 2026-12-21): every solve of the session as a dot,
 * the session's chosen averages as lines (up to three; BLD: none) and the best single so far as dashed steps; "Spread"
 * switches to the time distribution. A tap on the chart opens the detailed trend sheet.
 */
export function TrendCard({ aValues, aTimes, aWindows, nDp, bGlow, bAnimate, onOpen }: Props) {
  const sId = useId().replace(/:/g, "");
  const [bSpread, setSpread] = useState(false);
  const trend = useMemo(() => overviewTrend(aValues, aWindows), [aValues, aWindows]);
  const dist = useMemo(() => (bSpread ? distribution(aValues) : null), [bSpread, aValues]);
  const aYears = useMemo(() => yearMarks(aTimes), [aTimes]);
  const bMoves = nDp === "moves";
  const label = (n: number) => (bMoves ? String(Math.round(n / 1000)) : formatLegend(n));

  let chart = <NotEnough />;
  if (!bSpread && trend) {
    const nLow = trend.aTicks[0] as number;
    const nHigh = trend.aTicks[trend.aTicks.length - 1] as number;
    const x = (nIndex: number) => (trend.nCount < 2 ? N_WIDTH / 2 : (nIndex / (trend.nCount - 1)) * N_WIDTH);
    const y = (nValue: number) => N_PAD + (1 - (Math.min(nValue, nHigh) - nLow) / (nHigh - nLow || 1)) * (N_HEIGHT - 2 * N_PAD);
    const path = (aPoints: readonly OverviewPoint[]) => aPoints.map((p, i) => `${i === 0 ? "M" : "L"}${x(p.nIndex).toFixed(1)} ${y(p.nValue).toFixed(1)}`).join("");
    // Steps: horizontal to the next best, then down.
    const sSteps = trend.aSteps.map((p, i) => (i === 0 ? `M${x(p.nIndex).toFixed(1)} ${y(p.nValue).toFixed(1)}` : `H${x(p.nIndex).toFixed(1)}V${y(p.nValue).toFixed(1)}`)).join("");
    // Zero-length round-capped segments draw round dots that keep their shape in the stretched viewBox.
    const sDots = trend.aDots.map((p) => `M${x(p.nIndex).toFixed(1)} ${y(p.nValue).toFixed(1)}h0`).join("");
    const bFew = trend.nCount < 50;
    // Without lines (BLD) the singles are the trend: accent dots.
    const bDotsMain = bFew || trend.aLines.length === 0;
    const style = (i: number) => A_LINE_STYLES[Math.min(trend.aLines.length - 1 - i, A_LINE_STYLES.length - 1)] as (typeof A_LINE_STYLES)[number];
    chart = (
      <>
        <button type="button" className="mt-2 flex h-[170px] w-full gap-2 text-left" onClick={onOpen} aria-label="Open time trend" data-testid="trend-chart">
          <div className="relative w-9 shrink-0 font-mono text-[10px] text-muted">
            {trend.aTicks.map((n) => (
              <span key={n} className="absolute right-0 -translate-y-1/2" style={{ top: `${(y(n) / N_HEIGHT) * 100}%` }}>
                {label(n)}
              </span>
            ))}
          </div>
          <svg viewBox={`0 0 ${N_WIDTH} ${N_HEIGHT}`} preserveAspectRatio="none" className="h-full min-w-0 flex-1 overflow-visible" role="img" aria-label="Time trend">
            <defs>
              <linearGradient id={`${sId}-g`} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="var(--color-gradient-from)" />
                <stop offset="1" stopColor="var(--color-gradient-to)" />
              </linearGradient>
              <filter id={`${sId}-glow`} x="-10%" y="-30%" width="120%" height="160%">
                <feGaussianBlur stdDeviation="8" />
              </filter>
            </defs>
            {trend.aTicks.map((n, i) => (
              <line key={n} x1="0" x2={N_WIDTH} y1={y(n)} y2={y(n)} stroke="var(--color-indent-0)" strokeDasharray={i === 0 ? undefined : "6 6"} vectorEffect="non-scaling-stroke" />
            ))}
            <path d={sDots} stroke={bDotsMain ? "var(--color-gradient-from)" : "var(--color-muted)"} strokeOpacity={bDotsMain ? (bFew ? 1 : 0.8) : 0.45} strokeWidth={bFew ? 6 : bDotsMain ? 3.5 : 2.2} strokeLinecap="round" vectorEffect="non-scaling-stroke" data-testid="trend-dots" />
            <path d={sSteps} fill="none" stroke="var(--color-pb-step)" strokeWidth="1.5" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" data-testid="trend-steps" />
            {trend.aLines.map((line, i) => {
              const bMain = i === trend.aLines.length - 1;
              const sPath = path(line.aPoints);
              return (
                <g key={line.sLabel} opacity={style(i).nOpacity}>
                  {bMain && bGlow && <path d={sPath} fill="none" stroke={`url(#${sId}-g)`} strokeWidth="6" opacity="0.45" filter={`url(#${sId}-glow)`} vectorEffect="non-scaling-stroke" />}
                  <path
                    d={sPath}
                    fill="none"
                    stroke={`url(#${sId}-g)`}
                    strokeWidth={style(i).nWidth}
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                    pathLength={1}
                    className={bAnimate ? "trend-draw" : undefined}
                    data-testid={bMain ? "trend-line" : "trend-line-minor"}
                  />
                </g>
              );
            })}
          </svg>
        </button>
        <div className="relative mt-1 ml-11 h-3.5 text-[10px] text-muted">
          {aYears.length > 0 ? (
            aYears.map((m) => (
              <span key={m.sLabel} className="absolute" style={{ left: `${(m.nIndex / Math.max(1, trend.nCount - 1)) * 100}%` }}>
                {m.sLabel}
              </span>
            ))
          ) : (
            <>
              <span className="absolute left-0">first</span>
              <span className="absolute right-0">now</span>
            </>
          )}
        </div>
        <p className="mt-1 flex gap-3.5 text-[12px] text-muted">
          {trend.aLines.map((line, i) => (
            <span key={line.sLabel} className="flex items-center gap-1.5">
              <i className="block h-[3px] w-3.5 rounded-full bg-linear-to-r from-gradient-from to-gradient-to" style={{ opacity: style(i).nOpacity }} />
              {line.sLabel}
            </span>
          ))}
          <span className="flex items-center gap-1.5">
            <i className="block w-3.5 border-t-2 border-dashed border-pb-step" />
            best single
          </span>
        </p>
      </>
    );
  } else if (bSpread && dist) {
    chart = (
      <div className="mt-2">
        <DistributionChart distribution={dist} nDp={nDp} bGlow={bGlow} />
      </div>
    );
  }

  return (
    <StatsBlock sTitle="TIME TREND" bTappable sTestId="time-trend">
      <div className="-mt-5 flex justify-end gap-1 self-end" role="group" aria-label="Chart">
        {(
          [
            ["Trend", false],
            ["Spread", true],
          ] as const
        ).map(([sLabel, bValue]) => (
          <button
            key={sLabel}
            type="button"
            aria-pressed={bSpread === bValue}
            className={`rounded-full px-2.5 py-0.5 text-[13px] font-medium ${bSpread === bValue ? "bg-accent text-white" : "bg-surface-2 text-muted"}`}
            onClick={() => setSpread(bValue)}
          >
            {sLabel}
          </button>
        ))}
      </div>
      {chart}
    </StatsBlock>
  );
}
