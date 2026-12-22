"use client";
import { Fragment, useMemo, useRef, useState } from "react";
import { StatsDetail, type AverageRef } from "@/components/stats/StatsDetail";
import { fitFontSize } from "@/components/fitText";
import { SolveDetail } from "@/components/times/SolveDetail";
import { useLongPress } from "@/components/useLongPress";
import type { Session, Solve } from "@/lib/db/schema";
import { formatStat, precisionFor } from "@/lib/stats/format";
import { formatMulti, multiSummary } from "@/lib/stats/multi";
import { buildRounds } from "@/lib/stats/compsim";
import { bpaWpa, targetForNext } from "@/lib/stats/prediction";
import { bestStat, currentStat, parseStat, sessionStats, statLabel, type StatSpec } from "@/lib/stats/customAverages";
import { sessionData } from "@/lib/stats/sessionCache";
import type { AverageKey } from "@/lib/stats/summary";
import { statRanks } from "@/lib/stats/averageRank";
import { bestProximity, type BestProximity } from "@/lib/stats/bestProximity";
import { CrownIcon } from "@/components/Icons";
import { RecordCrown } from "./RecordCrown";
import { averageSize, averageValue, recordTier, type RecordTier, type RegionRecords } from "@/lib/records/records";
import { S_GRADIENT, S_GRADIENT_TEXT } from "@/components/stats/StatsBlock";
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
 * With `bLine` (standard sessions, user request) a 2 px proximity line sits under the value: filled by how
 * close the current AoN / MoN / WoN is to the session's best, fully opaque within 10 %, fading beyond.
 * At the best, a crown sits above the label and label and value use the accent gradient; places 2-10 of a
 * long session (AoN / MoN up to 12) get a small "PB n!" pill there instead.
 */
function StatCell({
  cell,
  bWide = false,
  onClick,
  sClassName = "",
  bLine = false,
  proximity = null,
  recordTier: tier = null,
  nRank = null,
}: {
  cell: Cell;
  bWide?: boolean;
  onClick?: () => void;
  sClassName?: string;
  bLine?: boolean;
  proximity?: BestProximity | null;
  /** The WCA average at or under a record: the record crown instead of the PB crown. */
  recordTier?: RecordTier | null;
  /** "PB n!" place of the current average (2-10), or null. */
  nRank?: number | null;
}) {
  const bPlaceholder = cell.sValue === "-" || cell.sValue === "...";
  const Tag = onClick && !bPlaceholder ? "button" : "div";
  const nMaxPx = bWide && !bPlaceholder && /[a-z]/i.test(cell.sValue) && cell.sValue !== "DNF" ? 17 : 22;
  const bBest = proximity?.bBest === true && !bPlaceholder;
  return (
    <Tag
      {...(Tag === "button" ? { type: "button" as const, onClick } : {})}
      className={`@container flex min-w-0 flex-col items-center justify-center ${bWide ? "col-span-2" : ""} ${Tag === "button" ? "pointer-events-auto" : ""} ${sClassName}`}
      data-best={bBest ? "" : undefined}
    >
      <span className={`relative text-[13px] font-medium whitespace-nowrap max-[359px]:text-[11px] ${bLine ? "leading-4" : ""} ${bBest ? S_GRADIENT_TEXT : "text-muted"}`}>
        {tier && !bPlaceholder && (
          <RecordCrown key={cell.sValue} tier={tier} nWidth={15} nTagPx={7} bPop sClassName="absolute bottom-full left-1/2 mb-px -translate-x-1/2" sTestId={`record-crown-${cell.sTestId}`} />
        )}
        {bBest && !tier && (
          // Keyed by the value: a new best pops the crown again.
          <CrownIcon key={cell.sValue} width="13" height="9" className="best-crown absolute bottom-full left-1/2 mb-px -translate-x-1/2" data-testid={`crown-${cell.sTestId}`} />
        )}
        {nRank !== null && !bBest && !tier && !bPlaceholder && (
          <span key={cell.sValue} className="pb-rank pb-rank-small absolute bottom-full left-1/2 mb-px -translate-x-1/2" data-testid={`pb-rank-${cell.sTestId}`}>
            PB {nRank}!
          </span>
        )}
        {cell.sLabel}
      </span>
      <span
        // Fixed line box: labels stay on one line whatever size each value shrinks to.
        className={`flex ${bLine ? "h-6" : "h-7"} items-center font-mono font-bold whitespace-nowrap tabular-nums ${bPlaceholder ? "text-muted" : bBest ? S_GRADIENT_TEXT : ""}`}
        style={{ fontSize: fitFontSize(cell.sValue, nMaxPx) }}
        data-testid={cell.sTestId}
      >
        {cell.sValue}
      </span>
      {bBest && <span className="sr-only">personal best</span>}
      {bLine && (
        <span
          className="mt-0.5 block h-0.5 w-[68%] overflow-hidden rounded-full bg-muted/25 transition-opacity duration-300"
          style={{ opacity: proximity ? proximity.nOpacity : 0.35 }}
          data-testid={`proximity-${cell.sTestId}`}
          aria-hidden="true"
        >
          <span
            className={`block h-full rounded-full transition-[width] duration-300 ${bBest ? S_GRADIENT : "bg-accent-text"}`}
            style={{ width: `${proximity && !bPlaceholder ? proximity.nFill * 100 : 0}%` }}
          />
        </span>
      )}
    </Tag>
  );
}

interface Props {
  /** Null while loading: the same cells render with placeholders so the layout never shifts. */
  session: Session | null;
  solves: readonly Solve[];
  /** Full width (no scramble image): one row of all values instead of 2 x 2. */
  bWide?: boolean;
  /** Records of the user's country (record crowns), or null. */
  records?: RegionRecords | null;
  /** Long press / right click on the card (standard sessions): open "Customise averages". */
  onCustomise?: () => void;
}

/**
 * Stats card on the timer. Standard sessions: AO5 AO12 / AO100 MEAN. Comp sim: BPA WPA / TO REACH
 * TARGET ("Guaranteed", "Not Possible" or the slowest single that still reaches the target).
 * Re-renders only after a solve (never during one).
 */
export function TimerStats({ session, solves, records = null, bWide = false, onCustomise }: Props) {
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
  const sStatIds = sessionStats(session?.stats, bBldSession).join(",");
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
  // "PB n!" places of the averages up to 12 (merged over overlapping windows), once per change of the solves.
  const aRanks = useMemo(() => (session?.type === "compsim" ? [] : statRanks(sStatIds.split(","), stats)), [stats, sStatIds, session?.type]);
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

  // Custom stats (user request): the session's own list (up to 5), else the default for the event
  // (BLD: AO5 SUCCESS / WO50 MEAN, since AO12 / AO100 say little at BLD accuracy).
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
    const proximity = value.kind === "time" && "nSize" in spec ? bestProximity(value.nMs, nBestMs, spec.nSize) : null;
    // The event's WCA average (Ao5, or Mo3 for 6x6 / 7x7 / 4BLD / 5BLD / FMC) at or under a record gets its crown.
    const size = session ? averageSize(session.event) : null;
    const bWcaAverage = size !== null && "nSize" in spec && spec.nSize === size.nSize && spec.kind === (size.bMean ? "mo" : "ao");
    const tier = bWcaAverage && session ? recordTier(nWcaAverageMs, "average", records, session.event) : null;
    return { cell: { sLabel: statLabel(sId), sValue, sTestId: `stat-${sId}` }, onClick, proximity, tier, nRank: aRanks[nIndex] ?? null };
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
          {cells.map(({ cell, onClick, proximity, tier, nRank }, i) => (
            <Fragment key={cell.sTestId}>
              {!bWide && nCount > 2 && i === nTop && <div className={`${nCount === 5 ? "col-span-6" : "col-span-2"} mx-2 h-px bg-surface-2`} />}
              <StatCell cell={cell} onClick={onClick} sClassName={span(i)} bLine proximity={proximity} recordTier={tier} nRank={nRank} />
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
