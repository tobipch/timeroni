"use client";
import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { fitFontSize } from "@/components/fitText";
import { CloseIcon } from "@/components/Icons";
import type { TrendWindow } from "@/lib/stats/charts";
import { formatStat } from "@/lib/stats/format";
import {
  bestInRange,
  bestSoFar,
  legendSeries,
  rangeTitle,
  trendBuckets,
  trendFrame,
  trendMarks,
  trendPeriods,
  trendSeries,
  trendSummary,
  type TrendBucket,
  type TrendNoun,
  type TrendRange,
} from "@/lib/stats/trendView";
import type { Precision } from "@/lib/timer/time";
import { NotEnough } from "./StatsBlock";
import { TrendPlot, type PlotLine } from "./TrendPlot";

/** Line styles from the largest average down: the smaller (noisier) ones recede. */
const A_LINE_STYLES = [
  { sColour: "var(--color-accent-text)", nWidth: 2.8, nOpacity: 1 },
  { sColour: "var(--color-gradient-from)", nWidth: 1.8, nOpacity: 0.8 },
  { sColour: "var(--color-muted)", nWidth: 1.4, nOpacity: 0.8 },
] as const;
const lineStyle = (i: number) => A_LINE_STYLES[Math.min(i, A_LINE_STYLES.length - 1)] as (typeof A_LINE_STYLES)[number];

interface Props {
  /** Effective results oldest first, DNF included (comp sim: the round results). */
  aValues: readonly number[];
  /** Creation times parallel to aValues; undefined for comp sim rounds (numbered instead). */
  aTimes?: readonly number[];
  /** The session's Ao / Mo stats (BLD and comp sim: none). */
  aWindows: readonly TrendWindow[];
  /** What a result is called: "Attempt" also shows success rates and a row of DNF ticks (BLD). */
  sNoun: TrendNoun;
  nDp: Precision;
  nDayStartHour: number;
  bAnimate: boolean;
  /** A result as shown elsewhere ("12.345+", "DNF"). */
  formatSingle: (nIndex: number) => string;
  /** Opens the solve's Time Detail (comp sim: the round). */
  onOpen: (nIndex: number) => void;
}

interface Choice {
  sPeriod: string;
  /** A part opened from the list; no period chip is active then. */
  zoom: TrendRange | null;
}

/**
 * The big time trend (user choice "E", 2026-12-23): choose a period, read values with the finger, mouse or
 * arrow keys in the head, and open a month, week, day or block of solves from the list below. The chart
 * stays in place, only the list scrolls; on wide screens the list is beside the chart.
 */
export function TrendView({ aValues, aTimes, aWindows, sNoun, nDp, nDayStartHour, bAnimate, formatSingle, onOpen }: Props) {
  const [nNowMs] = useState(() => Date.now());
  const [bReduced] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [choice, setChoice] = useState<Choice>({ sPeriod: "All", zoom: null });
  const [nMarked, setMarked] = useState<number | null>(null);
  // Lines the user switched on or off in the legend, by label; the others follow the period.
  const [M_lines, setLines] = useState<Readonly<Record<string, boolean>>>({});
  const [bSingles, setSingles] = useState(true);
  const [bBest, setBest] = useState(true);

  const bBld = sNoun === "Attempt";
  const nLastIndex = aValues.length - 1;
  const aPeriods = useMemo(() => trendPeriods(aValues, aTimes, nNowMs, nDayStartHour, !bBld), [aValues, aTimes, nNowMs, nDayStartHour, bBld]);
  const range = useMemo<TrendRange>(() => {
    const { zoom } = choice;
    // A solve may have been deleted meanwhile.
    if (zoom && zoom.nFrom < nLastIndex) return { nFrom: zoom.nFrom, nTo: Math.min(zoom.nTo, nLastIndex) };
    return aPeriods.find((p) => p.sLabel === choice.sPeriod) ?? { nFrom: 0, nTo: nLastIndex };
  }, [choice, aPeriods, nLastIndex]);
  const nMarker = nMarked === null ? null : Math.min(range.nTo, Math.max(range.nFrom, nMarked));

  const aSeries = useMemo(() => trendSeries(aValues, aWindows), [aValues, aWindows]);
  const aBest = useMemo(() => bestSoFar(aValues), [aValues]);
  const marks = useMemo(() => (aTimes ? trendMarks(aTimes, nDayStartHour) : undefined), [aTimes, nDayStartHour]);
  const context = useMemo(() => ({ aTimes, nDayStartHour, nNowMs, sNoun }), [aTimes, nDayStartHour, nNowMs, sNoun]);
  const aBuckets = useMemo(() => trendBuckets(aValues, range, context), [aValues, range, context]);
  const summary = useMemo(() => trendSummary(aValues, range), [aValues, range]);

  const aLegend = useMemo(() => legendSeries(aSeries, range.nTo - range.nFrom + 1, M_lines), [aSeries, range, M_lines]);
  const aLines = useMemo<PlotLine[]>(
    () =>
      aSeries
        .map((s, i) => ({ sLabel: s.sLabel, aValues: s.aValues, ...lineStyle(i) }))
        .filter((s) => aLegend.some((l) => l.sLabel === s.sLabel && l.bOn))
        // Smaller averages behind the larger ones.
        .reverse(),
    [aSeries, aLegend],
  );
  const frame = useMemo(() => {
    const main = aSeries.find((s) => s.sLabel === aLines[aLines.length - 1]?.sLabel);
    return trendFrame(aValues, range, main, bBest ? aBest : null);
  }, [aValues, range, aSeries, aLines, aBest, bBest]);

  if (trendSummary(aValues, { nFrom: 0, nTo: nLastIndex }).nFinished < 2) return <NotEnough />;

  const show = (next: Choice) => {
    setChoice(next);
    setMarked(null);
  };
  const nBestIndex = summary.nBestIndex;
  // Head without a marker: the period in numbers; the largest average that has a value in it.
  const best = aSeries.map((s) => ({ s, nBest: bestInRange(s.aValues, range) })).find((e) => e.nBest !== null);
  const aRest: HeadValue[] = [
    ...(bBld ? [{ sName: "Success", sValue: `${Math.round((summary.nFinished / summary.nCount) * 100)}%` }] : []),
    { sName: "Mean", sValue: summary.nMean === null ? "DNF" : formatStat(summary.nMean, nDp) },
    { sName: sNoun === "Round" ? "Best round" : "Best single", sValue: nBestIndex < 0 ? "DNF" : formatSingle(nBestIndex), bBest: true },
    ...(best ? [{ sName: `Best ${best.s.sLabel}`, sValue: formatStat(best.nBest, nDp) }] : []),
  ];
  // With a marker: the solve and the session's two largest averages at that point (none: the best so far).
  const aMarked: HeadValue[] =
    nMarker === null
      ? []
      : [
          { sName: sNoun === "Round" ? "Result" : "Single", sValue: formatSingle(nMarker) },
          ...(aSeries.length > 0
            ? aSeries.slice(0, 2).reverse().map((s) => ({ sName: s.sLabel, sValue: formatStat(s.aValues[nMarker], nDp) }))
            : [{ sName: "Best so far", sValue: formatStat(aBest[nMarker], nDp, true), bBest: true }]),
        ];
  const sNumber = nMarker === null ? "" : `${sNoun} ${(nMarker + 1).toLocaleString("en-US")}`;
  const when = nMarker === null || !aTimes ? null : markedWhen(aTimes[nMarker] as number, context);
  const nBucket = nMarker === null ? -1 : aBuckets.findIndex((b) => b.nFrom <= nMarker && nMarker <= b.nTo);

  const openBucket = (bucket: TrendBucket) => {
    // Too little for a chart of its own (or already the whole chart): point at its best solve instead.
    if (bucket.nFinished < 2 || bucket.nCount === summary.nCount) setMarked(bucket.nBestIndex < 0 ? bucket.nTo : bucket.nBestIndex);
    else show({ sPeriod: choice.sPeriod, zoom: { nFrom: bucket.nFrom, nTo: bucket.nTo } });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5 wide:flex-row wide:gap-3.5" data-testid="time-trend-sheet">
      <div className="flex shrink-0 flex-col gap-2.5 wide:min-h-0 wide:w-[62%] wide:shrink">
        {(aPeriods.length > 1 || choice.zoom) && (
          <div className="flex gap-1.5 wide:w-fit" role="group" aria-label="Period">
            {aPeriods.map((p) => {
              const bOn = choice.zoom === null && choice.sPeriod === p.sLabel;
              return (
                <button
                  key={p.sLabel}
                  type="button"
                  aria-pressed={bOn}
                  className={`h-9 rounded-full text-[13.5px] font-medium whitespace-nowrap wide:px-4 max-[359px]:text-[12px] ${aPeriods.length > 1 ? "flex-auto px-2 max-[359px]:px-1" : "px-5"} ${bOn ? "bg-accent text-white" : "bg-surface text-muted"}`}
                  onClick={() => show({ sPeriod: p.sLabel, zoom: null })}
                >
                  {p.sLabel}
                </button>
              );
            })}
          </div>
        )}

        <div className="relative shrink-0 rounded-xl bg-surface" data-testid="trend-head">
          {nMarker === null ? (
            <Head sTitle={rangeTitle(range, context)} sRight={`${summary.nCount.toLocaleString("en-US")} ${sNoun.toLowerCase()}${summary.nCount === 1 ? "" : "s"}`} aValues={aRest} />
          ) : (
            <>
              <button type="button" className="press-give block w-full text-left" onClick={() => onOpen(nMarker)} data-testid="trend-open">
                <Head sTitle={when ? when.sDay : sNumber} sTime={when?.sTime} sRight={`${aTimes ? sNumber : "Open"} \u203a`} aValues={aMarked} bCloseRoom />
              </button>
              <button type="button" className="absolute top-0 right-0 flex h-10 w-10 items-center justify-center text-muted" aria-label="Clear selection" onClick={() => setMarked(null)}>
                <CloseIcon />
              </button>
            </>
          )}
        </div>

        <div className="flex flex-col rounded-xl bg-surface px-3 pt-2.5 pb-2.5 wide:min-h-0 wide:flex-1">
          <div className="h-[clamp(130px,calc(40dvh-75px),320px)] wide:h-auto wide:min-h-[70px] wide:flex-1">
            <TrendPlot
              aValues={aValues}
              aTimes={aTimes}
              marks={marks}
              range={range}
              frame={frame}
              aLines={aLines}
              bSingles={bSingles}
              aBest={bBest ? aBest : null}
              bDnfRow={bBld}
              bMoves={nDp === "moves"}
              bAnimate={bAnimate && !bReduced}
              nMarker={nMarker}
              sMarkerText={nMarker === null ? "No solve chosen" : [sNumber, ...aMarked.map((v) => `${v.sName} ${v.sValue}`), ...(when ? [when.sDay, when.sTime] : [])].join(", ")}
              onMark={setMarked}
              onOpen={onOpen}
            />
          </div>
          <div className="mt-2 flex shrink-0 flex-wrap gap-1" role="group" aria-label="Lines">
            {[...aLegend].reverse().map((l) => {
              const style = lineStyle(aSeries.findIndex((s) => s.sLabel === l.sLabel));
              return (
                <LegendChip key={l.sLabel} sLabel={l.sLabel} bOn={l.bOn} onToggle={() => setLines((M) => ({ ...M, [l.sLabel]: !l.bOn }))}>
                  <i className="block h-[3px] w-3.5 rounded-full" style={{ background: style.sColour, opacity: style.nOpacity }} />
                </LegendChip>
              );
            })}
            <LegendChip sLabel={sNoun === "Round" ? "round" : bBld ? "success" : "single"} bOn={bSingles} onToggle={() => setSingles(!bSingles)}>
              <i className="block h-1.5 w-1.5 rounded-full" style={{ background: aLines.length === 0 || summary.nCount < 60 ? "var(--color-gradient-from)" : "var(--color-muted)" }} />
            </LegendChip>
            <LegendChip sLabel="best" bOn={bBest} onToggle={() => setBest(!bBest)}>
              <i className="block w-3.5 border-t-2 border-dashed border-pb-step" />
            </LegendChip>
          </div>
        </div>
      </div>

      {/* Remounted per period, so a new list starts at its top. */}
      <TrendList key={`${range.nFrom}-${range.nTo}`} aBuckets={aBuckets} nSelected={nBucket} sNoun={sNoun} nDp={nDp} formatSingle={formatSingle} onOpen={openBucket} />
    </div>
  );
}

/** Day and clock time of a solve: "Today" / "2 Dec 2026", "18:32". */
function markedWhen(nMs: number, context: { nDayStartHour: number; nNowMs: number; sNoun: TrendNoun }): { sDay: string; sTime: string } {
  return {
    sDay: rangeTitle({ nFrom: 0, nTo: 0 }, { ...context, aTimes: [nMs] }),
    sTime: new Date(nMs).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }),
  };
}

interface HeadValue {
  sName: string;
  sValue: string;
  bBest?: boolean;
}

function Head({ sTitle, sTime, sRight, aValues, bCloseRoom = false }: { sTitle: string; sTime?: string; sRight: string; aValues: HeadValue[]; bCloseRoom?: boolean }) {
  return (
    <span className="block px-3 pt-2.5 pb-2.5">
      <span className={`flex h-5 items-center justify-between gap-2 text-sm ${bCloseRoom ? "pr-7" : ""}`}>
        <span className="truncate font-semibold">
          {sTitle}
          {/* Left out on very narrow phones; Time Detail shows it. */}
          {sTime && <span className="max-[359px]:hidden">, {sTime}</span>}
        </span>
        <span className="shrink-0 text-muted">{sRight}</span>
      </span>
      <span className="mt-1.5 grid grid-cols-3 gap-2">
        {aValues.map((v) => (
          <span key={v.sName} className="@container block min-w-0">
            <span className="block text-xs font-medium text-muted">{v.sName}</span>
            <span className={`block font-mono leading-[26px] font-bold whitespace-nowrap tabular-nums ${v.bBest ? "text-pb-text" : ""}`} style={{ fontSize: fitFontSize(v.sValue, 19) }}>
              {v.sValue}
            </span>
          </span>
        ))}
      </span>
    </span>
  );
}

function LegendChip({ sLabel, bOn, onToggle, children }: { sLabel: string; bOn: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={bOn}
      className={`flex h-8 items-center gap-1.5 rounded-full px-2 text-[12.5px] max-[359px]:px-1.5 ${bOn ? "bg-surface-2" : "text-muted ring-1 ring-muted/30 ring-inset"}`}
      onClick={onToggle}
      data-testid={`trend-toggle-${sLabel}`}
    >
      <span className={bOn ? undefined : "opacity-50"}>{children}</span>
      {sLabel}
    </button>
  );
}

interface ListProps {
  aBuckets: TrendBucket[];
  /** The part that holds the marked solve, -1 = none. */
  nSelected: number;
  sNoun: TrendNoun;
  nDp: Precision;
  formatSingle: (nIndex: number) => string;
  onOpen: (bucket: TrendBucket) => void;
}

const N_ROW_PX = 42;
/** Head and rows share the grid; the font size is that of the times, which set the column widths (em). */
const S_ROW = "grid gap-x-3 px-3 text-right text-[15px] @max-[300px]:gap-x-2 @max-[300px]:text-[13px]";
/** Width of a mono column: its longest text (0.62 em per character), at least the heading. */
const columnWidth = (aTexts: string[]) => `${Math.max(2.4, ...aTexts.map((s) => s.length * 0.62)).toFixed(2)}em`;

const TrendList = memo(function TrendList({ aBuckets, nSelected, sNoun, nDp, formatSingle, onOpen }: ListProps) {
  const elScroll = useRef<HTMLDivElement>(null);
  const bBld = sNoun === "Attempt";
  const aRows = useMemo(
    () =>
      aBuckets.map((b) => ({
        sCount: bBld ? `${b.nFinished}/${b.nCount}` : b.nCount.toLocaleString("en-US"),
        sMean: b.nMean === null ? "DNF" : formatStat(b.nMean, nDp),
        sBest: b.nBestIndex < 0 ? "DNF" : formatSingle(b.nBestIndex),
      })),
    [aBuckets, bBld, nDp, formatSingle],
  );
  const sColumns = `minmax(0,1fr) ${Math.max(bBld ? 48 : 40, ...aRows.map((r) => r.sCount.length * 8))}px ${columnWidth(aRows.map((r) => r.sMean))} ${columnWidth(aRows.map((r) => r.sBest))}`;

  // The row of the marked solve scrolls into view (only the list, never the sheet).
  useEffect(() => {
    const el = elScroll.current;
    if (!el || nSelected < 0) return;
    const nTop = nSelected * N_ROW_PX;
    if (nTop < el.scrollTop) el.scrollTop = nTop;
    else if (nTop + N_ROW_PX > el.scrollTop + el.clientHeight) el.scrollTop = nTop + N_ROW_PX - el.clientHeight;
  }, [nSelected]);

  return (
    <div className="@container flex max-h-full min-h-0 flex-col overflow-hidden rounded-xl bg-surface pt-2 wide:flex-1 wide:self-start">
      <div className={`${S_ROW} shrink-0 pb-1.5 font-medium text-muted *:text-xs`} style={{ gridTemplateColumns: sColumns }} aria-hidden="true">
        <span />
        <span>{bBld ? "Success" : `${sNoun}s`}</span>
        <span>Mean</span>
        <span>Best</span>
      </div>
      <div ref={elScroll} className="min-h-0 overflow-y-auto overscroll-contain" data-testid="trend-list">
        <ul>
          {aBuckets.map((b, i) => {
            const row = aRows[i] as (typeof aRows)[number];
            return (
              <li key={b.nFrom}>
                <button
                  type="button"
                  className={`${S_ROW} relative w-full items-center border-t border-muted/20 ${i === nSelected ? "bg-accent/12 shadow-[inset_3px_0_0_var(--color-accent)]" : ""}`}
                  style={{ gridTemplateColumns: sColumns, height: `${N_ROW_PX}px` }}
                  aria-current={i === nSelected ? "true" : undefined}
                  onClick={() => onOpen(b)}
                >
                  <span className="truncate text-left text-sm font-medium @max-[300px]:text-[13px]">{b.sLabel}</span>
                  <span className={`text-sm tabular-nums @max-[300px]:text-[13px] ${i === nSelected ? "" : "text-muted"}`}>
                    {row.sCount}
                    <span className="sr-only"> {bBld ? "successes" : `${sNoun.toLowerCase()}s`}, mean </span>
                  </span>
                  <span className="font-mono font-bold tabular-nums">
                    {row.sMean}
                    <span className="sr-only">, best </span>
                  </span>
                  <span className="font-mono font-bold text-pb-text tabular-nums">{row.sBest}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
});
