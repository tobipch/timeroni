"use client";
import { useMemo, useRef, useState } from "react";
import { StatsDetail, type AverageRef } from "@/components/stats/StatsDetail";
import { fitFontSize } from "@/components/fitText";
import { SolveDetail } from "@/components/times/SolveDetail";
import { useLongPress } from "@/components/useLongPress";
import type { Session, Solve } from "@/lib/db/schema";
import { formatStat, precisionFor } from "@/lib/stats/format";
import { formatMulti, multiSummary } from "@/lib/stats/multi";
import { buildRounds } from "@/lib/stats/compsim";
import { bpaWpa, targetForNext } from "@/lib/stats/prediction";
import { bestStat, currentStat, parseStat, sessionStats, statLabel, toGoText, type StatSpec } from "@/lib/stats/customAverages";
import { sessionData } from "@/lib/stats/sessionCache";
import type { AverageKey } from "@/lib/stats/summary";
import { RecordCrown } from "./RecordCrown";
import { averageSize, averageValue, recordTier, type RecordTier, type RegionRecords } from "@/lib/records/records";
import { S_GRADIENT_TEXT } from "@/components/stats/StatsBlock";
import { usePrecision } from "@/lib/settings/settings";
import { formatMs } from "@/lib/timer/time";

interface Cell {
  sLabel: string;
  sValue: string;
  /** Small grey text instead of the "-" ("88 to go"). */
  sHint?: string | null;
  sTestId: string;
}

const isPlaceholder = (sValue: string) => sValue === "-" || sValue === "...";

/**
 * Comp sim and MultiBLD cell: label 13 medium, value mono 22 bold; placeholders ("-", "...") grey, as in
 * CubeTime. Like CubeTime's scaling text, a value that does not fit shrinks to the cell width.
 */
function StatCell({ cell, bWide = false }: { cell: Cell; bWide?: boolean }) {
  const bPlaceholder = isPlaceholder(cell.sValue);
  const nMaxPx = bWide && !bPlaceholder && /[a-z]/i.test(cell.sValue) && cell.sValue !== "DNF" ? 17 : 22;
  return (
    <div className={`@container flex min-w-0 flex-col items-center justify-center ${bWide ? "col-span-2" : ""}`}>
      <span className="text-[13px] font-medium whitespace-nowrap text-muted max-[359px]:text-[11px]">{cell.sLabel}</span>
      <span
        // Fixed line box: labels stay on one line whatever size each value shrinks to.
        className={`flex h-7 items-center font-mono font-bold whitespace-nowrap tabular-nums ${bPlaceholder ? "text-muted" : ""}`}
        style={{ fontSize: fitFontSize(cell.sValue, nMaxPx) }}
        data-testid={cell.sTestId}
      >
        {cell.sValue}
      </span>
    </div>
  );
}

/**
 * One average of a standard session, as large as it fits (user request 2026-12-23: readable with the phone on
 * the table): label left, value right in a card row; above each other in the full-width card (`bColumn`). At
 * the session's best label and value use the accent gradient; a WCA record wears its crown.
 */
function StatRow({ cell, onClick, bBest, recordTier: tier, bColumn }: { cell: Cell; onClick?: () => void; bBest: boolean; recordTier: RecordTier | null; bColumn: boolean }) {
  const bPlaceholder = isPlaceholder(cell.sValue);
  const Tag = onClick && !bPlaceholder ? "button" : "div";
  const sColour = bPlaceholder ? "text-muted" : bBest ? S_GRADIENT_TEXT : "";
  return (
    <Tag
      {...(Tag === "button" ? { type: "button" as const, onClick } : {})}
      className={`flex min-h-0 min-w-0 flex-1 items-center ${bColumn ? "flex-col justify-center" : "gap-2"} ${Tag === "button" ? "pointer-events-auto" : ""}`}
      data-best={bBest && !bPlaceholder ? "" : undefined}
    >
      <span className={`relative shrink-0 text-xs font-medium whitespace-nowrap ${bBest && !bPlaceholder ? S_GRADIENT_TEXT : "text-muted"}`}>
        {tier && !bPlaceholder && (
          <RecordCrown key={cell.sValue} tier={tier} nWidth={15} nTagPx={7} bPop sClassName="absolute bottom-full left-1/2 mb-px -translate-x-1/2" sTestId={`record-crown-${cell.sTestId}`} />
        )}
        {cell.sLabel}
      </span>
      <span className={`@container flex h-8 min-w-0 items-center ${bColumn ? "w-full justify-center" : "flex-1 justify-end"}`}>
        {bPlaceholder && cell.sHint ? (
          <span className="text-xs whitespace-nowrap text-muted tabular-nums" data-testid={cell.sTestId}>
            {cell.sHint}
          </span>
        ) : (
          <span className={`font-mono leading-none font-bold whitespace-nowrap tabular-nums ${sColour}`} style={{ fontSize: fitFontSize(cell.sValue, 28) }} data-testid={cell.sTestId}>
            {cell.sValue}
          </span>
        )}
      </span>
      {bBest && !bPlaceholder && <span className="sr-only">personal best</span>}
    </Tag>
  );
}

interface Props {
  /** Null while loading: the same cells render with placeholders so the layout never shifts. */
  session: Session | null;
  solves: readonly Solve[];
  /** Full width (no scramble image): one row of all values instead of 2 x 2. */
  bWide?: boolean;
  /** Standard sessions: how many stats of the session's list (`timerStatCount`). */
  nStats: number;
  /** Records of the user's country (record crowns), or null. */
  records?: RegionRecords | null;
  /** Long press / right click on the card (standard sessions): open "Customise averages". */
  onCustomise?: () => void;
}

/**
 * Stats card on the timer. Standard sessions: the first stats of the session's list (`nStats`), large. Comp sim: BPA WPA / TO REACH
 * TARGET ("Guaranteed", "Not Possible" or the slowest single that still reaches the target).
 * Re-renders only after a solve (never during one).
 */
export function TimerStats({ session, solves, records = null, bWide = false, nStats, onCustomise }: Props) {
  const bLongPressedRef = useRef(false);
  const longPress = useLongPress(() => {
    bLongPressedRef.current = true;
    onCustomise?.();
  }, () => undefined);
  const bLongPressable = onCustomise !== undefined;
  const sGrid = bWide ? "grid h-full grid-flow-col auto-cols-fr items-center gap-x-2 px-3" : "grid h-full grid-cols-2 grid-rows-[1fr_auto_1fr] gap-x-2 px-3 py-2";
  const divider = bWide ? null : <div className="col-span-2 mx-2 h-px bg-surface-2" />;
  const nDp = precisionFor(session?.event, usePrecision());
  const { aOldestFirst, stats } = useMemo(() => sessionData(solves), [solves]);
  const [average, setAverage] = useState<AverageRef | null>(null);
  const [sDetailId, setDetailId] = useState<string | null>(null);
  // Best window per stat (AoN / MoN / WoN; null for the others), recomputed only when the solves change.
  const bBldSession = session !== null && /^\d{3}bf$/.test(session.event);
  const sStatIds = sessionStats(session?.stats, bBldSession).slice(0, nStats).join(",");
  const aBestMs = useMemo(() => {
    if (session?.type === "compsim") return [];
    return sStatIds.split(",").map((sId) => {
      const spec = parseStat(sId);
      if (!spec) return null;
      // The usual averages are kept by the shared session statistics (extended per solve, not recomputed).
      const shared = spec.kind === "ao" || spec.kind === "mo" ? stats.averages[`${spec.kind}${spec.nSize}` as AverageKey] : undefined;
      return shared ? (shared.best?.nValue ?? null) : (bestStat(spec, stats.values)?.nValue ?? null);
    });
  }, [stats, sStatIds, session?.type]);
  // Current values per stat and the WCA average of the event: once per change of the solves, not per render
  // (the timer renders several times after each solve; "mean" and the event filter go over every solve).
  const aCurrent = useMemo(() => sStatIds.split(",").map((sId) => {
    const spec = parseStat(sId);
    return spec ? currentStat(spec, solves) : null;
  }), [sStatIds, solves]);
  const sSessionEvent = session?.event;
  const nWcaAverageMs = useMemo(
    () => (sSessionEvent ? (averageValue(solves.filter((s) => s.event === sSessionEvent), sSessionEvent)?.nValue ?? null) : null),
    [solves, sSessionEvent],
  );
  const round = useMemo(() => (session?.type === "compsim" ? (buildRounds(solves)[0] ?? null) : null), [session, solves]);

  if (session?.event === "333mbf") {
    // MultiBLD: results are cubes and points, not times (user request).
    const summary = multiSummary(solves);
    const sMean = summary.nMeanPoints === null ? "-" : summary.nMeanPoints.toFixed(2);
    const sAccuracy = summary.nAccuracy === null ? "-" : `${(summary.nAccuracy * 100).toFixed(1)}%`;
    return (
      <div className={sGrid} data-testid="timer-stats">
        <StatCell cell={{ sLabel: "BEST", sValue: summary.best ? formatMulti(summary.best) : "-", sTestId: "stat-multi-best" }} />
        <StatCell cell={{ sLabel: "LAST", sValue: summary.last ? formatMulti(summary.last) : "-", sTestId: "stat-multi-last" }} />
        {divider}
        <StatCell cell={{ sLabel: "MEAN PTS", sValue: sMean, sTestId: "stat-multi-mean" }} />
        <StatCell cell={{ sLabel: "ACCURACY", sValue: sAccuracy, sTestId: "stat-multi-accuracy" }} />
      </div>
    );
  }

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

  // Custom stats (user request): the session's own list, else the default for the event (BLD: AO5 SUCCESS
  // WO50, since AO12 / AO100 say little at BLD accuracy). The others of the list are in the Stats tab.
  const aIds = sStatIds.split(",");
  const cells = aIds.map((sId, nIndex) => {
    const spec = parseStat(sId) as StatSpec;
    const value = aCurrent[nIndex] ?? currentStat(spec, solves);
    const sValue = value.kind === "rate" ? (value.nRate === null ? "-" : `${(value.nRate * 100).toFixed(2)}%`) : formatStat(value.nMs, nDp, spec.kind === "best");
    // As in CubeTime, tapping an average opens the Stats Detail of its current window.
    const onClick =
      (spec.kind === "ao" || spec.kind === "mo") && value.kind === "time" && value.nMs !== null
        ? () => setAverage({ sName: statLabel(sId), nValueMs: value.nMs as number, nEnd: solves.length - 1, nSize: spec.nSize, bMean: spec.kind === "mo" })
        : undefined;
    const nBestMs = aBestMs[nIndex] ?? null;
    const bBest = value.kind === "time" && value.nMs !== null && nBestMs !== null && Number.isFinite(value.nMs) && value.nMs <= nBestMs;
    // The event's WCA average (Ao5, or Mo3 for 6x6 / 7x7 / 4BLD / 5BLD / FMC) at or under a record gets its crown.
    const size = session ? averageSize(session.event) : null;
    const bWcaAverage = size !== null && "nSize" in spec && spec.nSize === size.nSize && spec.kind === (size.bMean ? "mo" : "ao");
    const tier = bWcaAverage && session ? recordTier(nWcaAverageMs, "average", records, session.event) : null;
    return { cell: { sLabel: statLabel(sId), sValue, sHint: session ? toGoText(spec, solves.length) : null, sTestId: `stat-${sId}` }, onClick, bBest, tier };
  });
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
        <div className={`flex h-full px-3 ${bWide ? "gap-x-2" : "flex-col py-1.5"}`} data-testid="timer-stats">
          {cells.map(({ cell, onClick, bBest, tier }) => (
            <StatRow key={cell.sTestId} cell={cell} onClick={onClick} bBest={bBest} recordTier={tier} bColumn={bWide} />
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
      <SolveDetail
        solve={solves.find((s) => s.id === sDetailId) ?? null}
        onClose={() => setDetailId(null)}
        onDeleted={() => setDetailId(null)}
        onOpenAverage={(ref) => {
          setDetailId(null);
          setAverage(ref);
        }}
      />
    </>
  );
}
