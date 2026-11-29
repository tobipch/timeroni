"use client";
import { useMemo } from "react";
import type { Session, Solve } from "@/lib/db/schema";
import { DNF } from "@/lib/stats/average";
import { buildRounds } from "@/lib/stats/compsim";
import { bpaWpa, targetForNext } from "@/lib/stats/prediction";
import { quickStats } from "@/lib/stats/summary";
import { formatMs } from "@/lib/timer/time";

export function formatStat(nMs: number | null | undefined): string {
  if (nMs === null || nMs === undefined) return "-";
  return nMs === DNF ? "DNF" : formatMs(nMs);
}

/** The 4 solves the next ao5 builds on: last 4 solves, or the current comp sim round with 4 solves. */
function runningFour(session: Session, aSolves: readonly Solve[]): Solve[] | null {
  if (session.type === "compsim") {
    const round = buildRounds(aSolves)[0];
    return round && round.format === "ao5" && round.solves.length === 4 ? round.solves : null;
  }
  return aSolves.length >= 4 ? aSolves.slice(0, 4) : null;
}

interface Props {
  /** Null while loading: the same rows render with "-" so the layout never shifts. */
  session: Session | null;
  solves: readonly Solve[];
}

/** Compact statistics below the timer. Re-renders only after a solve (never during one). */
export function TimerStats({ session, solves }: Props) {
  const stats = useMemo(() => quickStats(solves), [solves]);
  const aFour = useMemo(() => (session ? runningFour(session, solves) : null), [session, solves]);
  const range = aFour ? bpaWpa(aFour) : null;
  const nTarget = session?.settings.nTargetAo5Ms;
  const target = aFour && nTarget !== undefined ? targetForNext(aFour, nTarget) : null;

  return (
    <div className="grid grid-cols-[auto_auto] gap-x-3 text-sm text-muted tabular-nums" data-testid="timer-stats">
      <span>ao5</span>
      <span className="text-fg" data-testid="stat-ao5">{formatStat(stats.nAo5)}</span>
      <span>ao12</span>
      <span className="text-fg" data-testid="stat-ao12">{formatStat(stats.nAo12)}</span>
      <span>ao100</span>
      <span className="text-fg">{formatStat(stats.nAo100)}</span>
      <span>mean</span>
      <span className="text-fg" data-testid="stat-mean">{formatStat(stats.nMeanMs)}</span>
      <span>BPA / WPA</span>
      <span className="text-fg" data-testid="stat-bpa-wpa">
        {range ? `${formatStat(range.nBpaMs)} / ${formatStat(range.nWpaMs)}` : "-"}
      </span>
      {target && nTarget !== undefined && (
        <>
          <span>sub {formatMs(nTarget)}</span>
          <span className="text-fg" data-testid="stat-target">
            {target.kind === "any" ? "any result" : target.kind === "impossible" ? "not possible" : `next <= ${formatMs(target.nMaxMs)}`}
          </span>
        </>
      )}
    </div>
  );
}
