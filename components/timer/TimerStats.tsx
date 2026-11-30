"use client";
import { useMemo, useState } from "react";
import { StatsDetail, type AverageRef } from "@/components/stats/StatsDetail";
import { fitFontSize } from "@/components/fitText";
import { SolveDetail } from "@/components/times/SolveDetail";
import type { Session, Solve } from "@/lib/db/schema";
import { formatStat } from "@/lib/stats/format";
import { buildRounds } from "@/lib/stats/compsim";
import { bpaWpa, targetForNext } from "@/lib/stats/prediction";
import { quickStats } from "@/lib/stats/summary";
import { usePrecision } from "@/lib/settings/settings";
import { formatMs } from "@/lib/timer/time";

interface Cell {
  sLabel: string;
  sValue: string;
  sTestId: string;
}

/**
 * Label 13 medium, value mono 22 bold; placeholders ("-", "...") grey, as in CubeTime. Like CubeTime's
 * scaling text, a value that does not fit (1:04.65, over an hour) shrinks to the cell width.
 */
function StatCell({ cell, bWide = false, onClick }: { cell: Cell; bWide?: boolean; onClick?: () => void }) {
  const bPlaceholder = cell.sValue === "-" || cell.sValue === "...";
  const Tag = onClick && !bPlaceholder ? "button" : "div";
  const nMaxPx = bWide && !bPlaceholder && /[a-z]/i.test(cell.sValue) && cell.sValue !== "DNF" ? 17 : 22;
  return (
    <Tag
      {...(Tag === "button" ? { type: "button" as const, onClick } : {})}
      className={`@container flex min-w-0 flex-col items-center justify-center ${bWide ? "col-span-2" : ""} ${Tag === "button" ? "pointer-events-auto" : ""}`}
    >
      <span className="text-[13px] font-medium whitespace-nowrap text-muted">{cell.sLabel}</span>
      <span
        // Fixed line box: labels stay on one line whatever size each value shrinks to.
        className={`flex h-7 items-center font-mono font-bold whitespace-nowrap tabular-nums ${bPlaceholder ? "text-muted" : ""}`}
        style={{ fontSize: fitFontSize(cell.sValue, nMaxPx) }}
        data-testid={cell.sTestId}
      >
        {cell.sValue}
      </span>
    </Tag>
  );
}

interface Props {
  /** Null while loading: the same cells render with placeholders so the layout never shifts. */
  session: Session | null;
  solves: readonly Solve[];
  /** Full width (no scramble image): one row of all values instead of 2 x 2. */
  bWide?: boolean;
}

/**
 * Stats card on the timer. Standard sessions: AO5 AO12 / AO100 MEAN. Comp sim: BPA WPA / TO REACH
 * TARGET ("Guaranteed", "Not Possible" or the slowest single that still reaches the target).
 * Re-renders only after a solve (never during one).
 */
export function TimerStats({ session, solves, bWide = false }: Props) {
  const sGrid = bWide ? "grid h-full grid-flow-col auto-cols-fr items-center gap-x-2 px-3" : "grid h-full grid-cols-2 grid-rows-[1fr_auto_1fr] gap-x-2 px-3 py-2";
  const divider = bWide ? null : <div className="col-span-2 mx-2 h-px bg-surface-2" />;
  const nDp = usePrecision();
  const stats = useMemo(() => quickStats(solves), [solves]);
  const aOldestFirst = useMemo(() => [...solves].reverse(), [solves]);
  const [average, setAverage] = useState<AverageRef | null>(null);
  const [sDetailId, setDetailId] = useState<string | null>(null);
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
      <div className={sGrid} data-testid="timer-stats">
        <StatCell cell={{ sLabel: "BPA", sValue: placeholder(range?.nBpaMs), sTestId: "stat-bpa" }} />
        <StatCell cell={{ sLabel: "WPA", sValue: placeholder(range?.nWpaMs), sTestId: "stat-wpa" }} />
        {divider}
        <StatCell bWide cell={{ sLabel: "TO REACH TARGET", sValue: sTarget, sTestId: "stat-target" }} />
      </div>
    );
  }

  // Blindfolded (user request): AO12 / AO100 say little at BLD accuracy; success rate and Wo50 instead.
  const bBld = session !== null && /bf$/.test(session.event);
  const aCells: Cell[] = [
    { sLabel: "AO5", sValue: formatStat(stats.nAo5, nDp), sTestId: "stat-ao5" },
    bBld
      ? { sLabel: "SUCCESS", sValue: stats.nSuccessRate === null ? "-" : `${(stats.nSuccessRate * 100).toFixed(2)}%`, sTestId: "stat-success" }
      : { sLabel: "AO12", sValue: formatStat(stats.nAo12, nDp), sTestId: "stat-ao12" },
    bBld ? { sLabel: "WO50", sValue: formatStat(stats.nWo50, nDp), sTestId: "stat-wo50" } : { sLabel: "AO100", sValue: formatStat(stats.nAo100, nDp), sTestId: "stat-ao100" },
    { sLabel: "MEAN", sValue: formatStat(stats.nMeanMs, nDp), sTestId: "stat-mean" },
  ];
  // As in CubeTime, tapping AO5 / AO12 / AO100 opens the Stats Detail of the current average.
  const open = (sName: string, nSize: number, nValue: number | null) => () => {
    if (nValue !== null) setAverage({ sName, nValueMs: nValue, nEnd: solves.length - 1, nSize, bMean: false });
  };
  return (
    <>
      <div className={sGrid} data-testid="timer-stats">
        <StatCell cell={aCells[0] as Cell} onClick={open("AO5", 5, stats.nAo5)} />
        <StatCell cell={aCells[1] as Cell} onClick={bBld ? undefined : open("AO12", 12, stats.nAo12)} />
        {divider}
        <StatCell cell={aCells[2] as Cell} onClick={bBld ? undefined : open("AO100", 100, stats.nAo100)} />
        <StatCell cell={aCells[3] as Cell} />
      </div>
      <StatsDetail
        average={average}
        aSolvesOldestFirst={aOldestFirst}
        event={session?.event ?? "333"}
        onClose={() => setAverage(null)}
        onSelectSolve={(sId) => {
          setAverage(null);
          setDetailId(sId);
        }}
      />
      <SolveDetail solve={solves.find((s) => s.id === sDetailId) ?? null} onClose={() => setDetailId(null)} onDeleted={() => setDetailId(null)} />
    </>
  );
}
