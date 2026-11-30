"use client";
import { Fragment, useMemo, useRef, useState } from "react";
import { StatsDetail, type AverageRef } from "@/components/stats/StatsDetail";
import { fitFontSize } from "@/components/fitText";
import { SolveDetail } from "@/components/times/SolveDetail";
import { useLongPress } from "@/components/useLongPress";
import type { Session, Solve } from "@/lib/db/schema";
import { formatStat } from "@/lib/stats/format";
import { buildRounds } from "@/lib/stats/compsim";
import { bpaWpa, targetForNext } from "@/lib/stats/prediction";
import { currentStat, parseStat, sessionStats, statLabel, type StatSpec } from "@/lib/stats/customAverages";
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
function StatCell({ cell, bWide = false, onClick, sClassName = "" }: { cell: Cell; bWide?: boolean; onClick?: () => void; sClassName?: string }) {
  const bPlaceholder = cell.sValue === "-" || cell.sValue === "...";
  const Tag = onClick && !bPlaceholder ? "button" : "div";
  const nMaxPx = bWide && !bPlaceholder && /[a-z]/i.test(cell.sValue) && cell.sValue !== "DNF" ? 17 : 22;
  return (
    <Tag
      {...(Tag === "button" ? { type: "button" as const, onClick } : {})}
      className={`@container flex min-w-0 flex-col items-center justify-center ${bWide ? "col-span-2" : ""} ${Tag === "button" ? "pointer-events-auto" : ""} ${sClassName}`}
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
  /** Long press / right click on the card (standard sessions): open "Customise averages". */
  onCustomise?: () => void;
}

/**
 * Stats card on the timer. Standard sessions: AO5 AO12 / AO100 MEAN. Comp sim: BPA WPA / TO REACH
 * TARGET ("Guaranteed", "Not Possible" or the slowest single that still reaches the target).
 * Re-renders only after a solve (never during one).
 */
export function TimerStats({ session, solves, bWide = false, onCustomise }: Props) {
  const bLongPressedRef = useRef(false);
  const longPress = useLongPress(() => {
    bLongPressedRef.current = true;
    onCustomise?.();
  }, () => undefined);
  const bLongPressable = onCustomise !== undefined;
  const sGrid = bWide ? "grid h-full grid-flow-col auto-cols-fr items-center gap-x-2 px-3" : "grid h-full grid-cols-2 grid-rows-[1fr_auto_1fr] gap-x-2 px-3 py-2";
  const divider = bWide ? null : <div className="col-span-2 mx-2 h-px bg-surface-2" />;
  const nDp = usePrecision();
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

  // Custom stats (user request): the session's own list (up to 5), else the default for the event
  // (BLD: AO5 SUCCESS / WO50 MEAN, since AO12 / AO100 say little at BLD accuracy).
  const bBld = session !== null && /bf$/.test(session.event);
  const aIds = sessionStats(session?.stats, bBld);
  const cells = aIds.map((sId) => {
    const spec = parseStat(sId) as StatSpec;
    const value = currentStat(spec, solves);
    const sValue = value.kind === "rate" ? (value.nRate === null ? "-" : `${(value.nRate * 100).toFixed(2)}%`) : formatStat(value.nMs, nDp, spec.kind === "best");
    // As in CubeTime, tapping an average opens the Stats Detail of its current window.
    const onClick =
      (spec.kind === "ao" || spec.kind === "mo") && value.kind === "time" && value.nMs !== null
        ? () => setAverage({ sName: statLabel(sId), nValueMs: value.nMs as number, nEnd: solves.length - 1, nSize: spec.nSize, bMean: spec.kind === "mo" })
        : undefined;
    return { cell: { sLabel: statLabel(sId), sValue, sTestId: `stat-${sId}` }, onClick };
  });
  // 1-2 values: one row; 3-4: two rows of two; 5: three on top, two below (approved mock-up 2).
  const nCount = cells.length;
  const sStandardGrid =
    nCount <= 2
      ? "grid h-full grid-flow-col auto-cols-fr items-center gap-x-2 px-3"
      : nCount === 5
        ? "grid h-full grid-cols-6 grid-rows-[1fr_auto_1fr] gap-x-1 px-2 py-2"
        : "grid h-full grid-cols-2 grid-rows-[1fr_auto_1fr] gap-x-2 px-3 py-2";
  const nTop = nCount === 5 ? 3 : 2;
  const span = (i: number) => (bWide || nCount <= 2 ? "" : nCount === 5 ? (i < 3 ? "col-span-2" : "col-span-3") : nCount === 3 && i === 2 ? "col-span-2" : "");
  return (
    <>
      <div
        className={`h-full ${bLongPressable ? "pointer-events-auto" : ""}`}
        {...(onCustomise ? longPress : {})}
        onClickCapture={(e) => {
          // The click that ends a long press must not also open a Stats Detail.
          if (!bLongPressedRef.current) return;
          bLongPressedRef.current = false;
          e.stopPropagation();
          e.preventDefault();
        }}
      >
        <div className={bWide ? sGrid : sStandardGrid} data-testid="timer-stats">
          {cells.map(({ cell, onClick }, i) => (
            <Fragment key={cell.sTestId}>
              {!bWide && nCount > 2 && i === nTop && <div className={`${nCount === 5 ? "col-span-6" : "col-span-2"} mx-2 h-px bg-surface-2`} />}
              <StatCell cell={cell} onClick={onClick} sClassName={span(i)} />
            </Fragment>
          ))}
        </div>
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
