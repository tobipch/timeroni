"use client";
import { useMemo } from "react";
import type { Session, Solve } from "@/lib/db/schema";
import { DNF } from "@/lib/stats/average";
import { buildRounds } from "@/lib/stats/compsim";
import { bpaWpa, targetForNext } from "@/lib/stats/prediction";
import { quickStats } from "@/lib/stats/summary";
import { usePrecision } from "@/lib/settings/settings";
import { formatAverageMs, formatMs, type Precision } from "@/lib/timer/time";

/** Formats a statistic: averages/means are rounded, singles truncated, to the shown precision. */
export function formatStat(nMs: number | null | undefined, nDp: Precision = 3, bSingle = false): string {
  if (nMs === null || nMs === undefined) return "-";
  if (nMs === DNF) return "DNF";
  return bSingle ? formatMs(nMs, nDp) : formatAverageMs(nMs, nDp);
}

interface Cell {
  sLabel: string;
  sValue: string;
  sTestId: string;
}

/** Label 13 medium, value mono 22 bold; placeholders ("-", "...") grey, as in CubeTime. */
function StatCell({ cell, bWide = false }: { cell: Cell; bWide?: boolean }) {
  const bPlaceholder = cell.sValue === "-" || cell.sValue === "...";
  return (
    <div className={`flex min-w-0 flex-col items-center justify-center ${bWide ? "col-span-2" : ""}`}>
      <span className="text-[13px] font-medium whitespace-nowrap text-muted">{cell.sLabel}</span>
      <span
        className={`font-mono text-[22px] leading-tight font-bold whitespace-nowrap tabular-nums ${bPlaceholder ? "text-muted" : ""} ${
          bWide && !bPlaceholder && /[a-z]/i.test(cell.sValue) && cell.sValue !== "DNF" ? "text-[17px]" : ""
        }`}
        data-testid={cell.sTestId}
      >
        {cell.sValue}
      </span>
    </div>
  );
}

interface Props {
  /** Null while loading: the same cells render with placeholders so the layout never shifts. */
  session: Session | null;
  solves: readonly Solve[];
}

/**
 * Stats card on the timer. Standard sessions: AO5 AO12 / AO100 MEAN. Comp sim: BPA WPA / TO REACH
 * TARGET ("Guaranteed", "Not Possible" or the slowest single that still reaches the target).
 * Re-renders only after a solve (never during one).
 */
export function TimerStats({ session, solves }: Props) {
  const nDp = usePrecision();
  const stats = useMemo(() => quickStats(solves), [solves]);
  const round = useMemo(() => (session?.type === "compsim" ? (buildRounds(solves)[0] ?? null) : null), [session, solves]);

  if (session?.type === "compsim") {
    const aFour = round && round.bCurrent && round.format === "ao5" && round.solves.length === 4 ? round.solves : null;
    const range = aFour ? bpaWpa(aFour) : null;
    const nTarget = session.settings.nTargetAo5Ms;
    const target = aFour && nTarget !== undefined ? targetForNext(aFour, nTarget) : null;
    const sTarget =
      target === null ? "..." : target.kind === "any" ? "Guaranteed" : target.kind === "impossible" ? "Not Possible" : formatMs(target.nMaxMs, nDp);
    const placeholder = (nMs: number | undefined) => (nMs === undefined ? "..." : formatStat(nMs, nDp));
    return (
      <div className="grid h-full grid-cols-2 grid-rows-[1fr_auto_1fr] gap-x-2 px-3 py-2" data-testid="timer-stats">
        <StatCell cell={{ sLabel: "BPA", sValue: placeholder(range?.nBpaMs), sTestId: "stat-bpa" }} />
        <StatCell cell={{ sLabel: "WPA", sValue: placeholder(range?.nWpaMs), sTestId: "stat-wpa" }} />
        <div className="col-span-2 mx-2 h-px bg-surface-2" />
        <StatCell bWide cell={{ sLabel: "TO REACH TARGET", sValue: sTarget, sTestId: "stat-target" }} />
      </div>
    );
  }

  const aCells: Cell[] = [
    { sLabel: "AO5", sValue: formatStat(stats.nAo5, nDp), sTestId: "stat-ao5" },
    { sLabel: "AO12", sValue: formatStat(stats.nAo12, nDp), sTestId: "stat-ao12" },
    { sLabel: "AO100", sValue: formatStat(stats.nAo100, nDp), sTestId: "stat-ao100" },
    { sLabel: "MEAN", sValue: formatStat(stats.nMeanMs, nDp), sTestId: "stat-mean" },
  ];
  return (
    <div className="grid h-full grid-cols-2 grid-rows-[1fr_auto_1fr] gap-x-2 px-3 py-2" data-testid="timer-stats">
      <StatCell cell={aCells[0] as Cell} />
      <StatCell cell={aCells[1] as Cell} />
      <div className="col-span-2 mx-2 h-px bg-surface-2" />
      <StatCell cell={aCells[2] as Cell} />
      <StatCell cell={aCells[3] as Cell} />
    </div>
  );
}
