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

interface Cell {
  sLabel: string;
  sValue: string;
  sTestId: string;
}

function StatCell({ cell }: { cell: Cell }) {
  return (
    <div className="flex flex-col items-center justify-center">
      <span className="text-[11px] font-medium tracking-wide text-muted uppercase">{cell.sLabel}</span>
      <span className="font-mono text-[21px] leading-tight font-bold tabular-nums" data-testid={cell.sTestId}>
        {cell.sValue}
      </span>
    </div>
  );
}

interface Props {
  /** Null while loading: the same cells render with "-" so the layout never shifts. */
  session: Session | null;
  solves: readonly Solve[];
}

/**
 * Stats card on the timer (2 x 2). Standard sessions: ao5, ao12, ao100, mean.
 * Comp sim: BPA, WPA, the time needed for the target and the round progress.
 * Re-renders only after a solve (never during one).
 */
export function TimerStats({ session, solves }: Props) {
  const stats = useMemo(() => quickStats(solves), [solves]);
  const round = useMemo(() => (session?.type === "compsim" ? (buildRounds(solves)[0] ?? null) : null), [session, solves]);

  let aCells: Cell[];
  if (session?.type === "compsim") {
    const aFour = round && round.format === "ao5" && round.solves.length === 4 ? round.solves : null;
    const range = aFour ? bpaWpa(aFour) : null;
    const nTarget = session.settings.nTargetAo5Ms;
    const target = aFour && nTarget !== undefined ? targetForNext(aFour, nTarget) : null;
    const sTarget =
      target === null ? "-" : target.kind === "any" ? "any" : target.kind === "impossible" ? "none" : formatMs(target.nMaxMs);
    const nInRound = round && round.nResultMs === null ? round.solves.length : 0;
    aCells = [
      { sLabel: "BPA", sValue: formatStat(range?.nBpaMs), sTestId: "stat-bpa" },
      { sLabel: "WPA", sValue: formatStat(range?.nWpaMs), sTestId: "stat-wpa" },
      { sLabel: nTarget === undefined ? "Target" : `Sub ${formatMs(nTarget)}`, sValue: sTarget, sTestId: "stat-target" },
      { sLabel: "Solve", sValue: `${nInRound + 1}/${round?.nSize ?? 5}`, sTestId: "stat-round" },
    ];
  } else {
    aCells = [
      { sLabel: "ao5", sValue: formatStat(stats.nAo5), sTestId: "stat-ao5" },
      { sLabel: "ao12", sValue: formatStat(stats.nAo12), sTestId: "stat-ao12" },
      { sLabel: "ao100", sValue: formatStat(stats.nAo100), sTestId: "stat-ao100" },
      { sLabel: "mean", sValue: formatStat(stats.nMeanMs), sTestId: "stat-mean" },
    ];
  }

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
