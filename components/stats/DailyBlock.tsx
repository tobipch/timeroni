"use client";
import { useEffect, useMemo, useState } from "react";
import { getDataStore } from "@/lib/data/client";
import type { Solve } from "@/lib/db/schema";
import { dayBars, dayKey, heatLevel, heatmapKeys, practiceStreak, shiftKey, summarizeDays, type DailySolve, type DaySummary } from "@/lib/stats/daily";
import { formatStat } from "@/lib/stats/format";
import { A_MONTHS, A_WEEKDAYS } from "@/lib/stats/timeGroups";
import { dayCsvFile } from "@/lib/export/formats";
import { saveFiles } from "@/lib/platform/saveFiles";
import { ShareIcon } from "@/components/Icons";
import type { Precision } from "@/lib/timer/time";
import { StatsBlock, S_GRADIENT_TEXT } from "./StatsBlock";

const N_WEEKS = 16;
const A_LEVEL_BG = ["bg-surface-2", "heat-1", "heat-2", "heat-3", "heat-4"];

function keyDate(sKey: string): Date {
  const [nYear, nMonth, nDay] = sKey.split("-").map(Number) as [number, number, number];
  return new Date(nYear, nMonth - 1, nDay);
}
/** Fixed names as in the Times tab ("Sep"; the en-GB locale says "Sept"). */
const dayLabel = (sKey: string) => {
  const date = keyDate(sKey);
  return `${A_WEEKDAYS[date.getDay()]} ${date.getDate()} ${A_MONTHS[date.getMonth()]}`;
};
const minutesText = (nMs: number) => `${Math.round(nMs / 60_000)} min`;

/**
 * DAILY (user request, approved prototype "Timeroni Tools"): 16 weeks of solves per day as a heatmap, the
 * practice streak, the chosen day's numbers and the last 7 days. "All sessions" mixes events, so it shows
 * counts and time only.
 */
/** Day summaries per solves array (a new array after every change): opening Stats again computes nothing. */
const M_DAYS = new WeakMap<readonly DailySolve[], { nDayStartHour: number; mDays: Map<string, DaySummary> }>();
function cachedDays(aSolves: readonly DailySolve[], nDayStartHour: number): Map<string, DaySummary> {
  const cached = M_DAYS.get(aSolves);
  if (cached && cached.nDayStartHour === nDayStartHour) return cached.mDays;
  const mDays = summarizeDays(aSolves, nDayStartHour);
  M_DAYS.set(aSolves, { nDayStartHour, mDays });
  return mDays;
}

export function DailyBlock({
  aSessionSolves,
  nDp,
  nDayStartHour,
  bCountsOnly = false,
}: {
  aSessionSolves: readonly Solve[];
  nDp: Precision;
  nDayStartHour: number;
  /** MultiBLD: results are not times, so the day shows counts and minutes only. */
  bCountsOnly?: boolean;
}) {
  const [bAll, setAll] = useState(false);
  const [aAll, setAllSolves] = useState<Solve[] | null>(null);
  const [sSelected, setSelected] = useState<string | null>(null);

  // All sessions: read once per change of the active session's solves (a new solve counts at once).
  useEffect(() => {
    if (!bAll) return;
    let bCurrent = true;
    getDataStore()
      .getAllSolves()
      .then((a) => {
        if (bCurrent) setAllSolves(a);
      })
      .catch((error: unknown) => getDataStore().logError("Daily stats", String(error)));
    return () => {
      bCurrent = false;
    };
  }, [bAll, aSessionSolves]);

  // "Today" follows the clock (checked every minute), so the block turns over at the day start.
  const [nNow, setNow] = useState(() => Date.now());
  useEffect(() => {
    const nTimer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(nTimer);
  }, []);

  const aSolves = useMemo(() => (bAll ? (aAll ?? []) : aSessionSolves), [bAll, aAll, aSessionSolves]);
  const mDays = useMemo(() => cachedDays(aSolves, nDayStartHour), [aSolves, nDayStartHour]);
  const sToday = dayKey(nNow, nDayStartHour);
  const aKeys = useMemo(() => heatmapKeys(sToday, N_WEEKS), [sToday]);
  const nMax = Math.max(1, ...aKeys.map((k) => (k ? (mDays.get(k)?.nCount ?? 0) : 0)));
  const nStreak = practiceStreak(mDays, sToday);
  const sDay = sSelected ?? sToday;
  const day: DaySummary | undefined = mDays.get(sDay);
  // The day's solves as bars (user choice "C2"): blue = at or under the mean of the 30 days before.
  const strip = useMemo(() => (day && !bAll && !bCountsOnly ? dayBars(aSolves, sDay, nDayStartHour) : null), [day, bAll, bCountsOnly, aSolves, sDay, nDayStartHour]);
  const aWeek = Array.from({ length: 7 }, (_, i) => shiftKey(sToday, i - 6));
  const nWeekMax = Math.max(1, ...aWeek.map((k) => mDays.get(k)?.nCount ?? 0));
  // A month name every 4 weeks, left out where it would repeat the one before ("Nov", "Nov").
  const aMonths = [0, 4, 8, 12]
    .map((nCol) => {
      const sKey = aKeys[nCol * 7];
      return sKey ? (A_MONTHS[keyDate(sKey).getMonth()] ?? "") : "";
    })
    .map((sMonth, i, a) => (i > 0 && sMonth === a[i - 1] ? "" : sMonth));
  const fmt = (n: number | null) => formatStat(n, nDp);
  const [sExportError, setExportError] = useState<string | null>(null);

  // The chosen day's solves as CSV (user request): this session's, or every session's with "All sessions".
  function exportDay() {
    setExportError(null);
    const aDay = aSolves.filter((s) => dayKey(s.createdAt, nDayStartHour) === sDay);
    const aSessions = getDataStore().getSnapshot().sessions;
    const sSession = bAll ? undefined : (aSessions.find((s) => s.id === aDay[0]?.sessionId)?.name ?? "Session");
    saveFiles([dayCsvFile(aDay, aSessions, sDay, sSession)]).catch((error: unknown) => {
      getDataStore().logError("Daily export", String(error));
      setExportError("Export failed. Try again.");
    });
  }

  return (
    <div className="col-span-2 flex flex-col gap-2.5">
      <StatsBlock sTitle="DAILY" bTappable sTestId="daily">
        <div className="-mt-5 mb-1 flex justify-end gap-1 self-end" role="group" aria-label="Daily stats of">
          {[
            ["Session", false],
            ["All sessions", true],
          ].map(([sLabel, bValue]) => (
            <button
              key={String(sLabel)}
              type="button"
              aria-pressed={bAll === bValue}
              className={`rounded-full px-2.5 py-0.5 text-[13px] font-medium ${bAll === bValue ? "bg-accent text-white" : "bg-surface-2 text-muted"}`}
              onClick={() => setAll(bValue as boolean)}
            >
              {sLabel}
            </button>
          ))}
        </div>
        <p className="flex items-baseline gap-1.5">
          <span className={`text-[28px] font-bold ${S_GRADIENT_TEXT}`} data-testid="daily-streak">
            {nStreak}
          </span>
          <span className="text-sm text-muted">{nStreak === 1 ? "day" : "days"} in a row with solves</span>
        </p>
        <div className="mt-2 grid grid-flow-col grid-cols-[repeat(16,minmax(0,1fr))] grid-rows-7 gap-[3px]" data-testid="daily-heatmap">
          {aKeys.map((sKey, i) =>
            sKey ? (
              <button
                key={sKey}
                type="button"
                aria-label={`${dayLabel(sKey)}: ${mDays.get(sKey)?.nCount ?? 0} solves`}
                aria-pressed={sKey === sDay}
                className={`aspect-square rounded-[3px] ${A_LEVEL_BG[heatLevel(mDays.get(sKey)?.nCount ?? 0, nMax)]} ${sKey === sDay ? "outline-2 outline-offset-1 outline-fg" : ""}`}
                onClick={() => setSelected(sKey)}
              />
            ) : (
              <span key={`empty-${i}`} />
            ),
          )}
        </div>
        <div className="mt-1.5 flex justify-between text-[11px] text-muted">
          {aMonths.map((s, i) => (
            <span key={i}>{s}</span>
          ))}
          <span>Today</span>
        </div>
      </StatsBlock>

      <StatsBlock sTitle={dayLabel(sDay).toUpperCase()} sTestId="daily-day">
        <p className="-mt-[18px] self-end text-[13px] text-muted" data-testid="daily-day-count">
          {day ? `${day.nCount} ${day.nCount === 1 ? "solve" : "solves"}${nDp === "moves" && !bAll ? "" : ` · ${minutesText(day.nSolvingMs)}`}` : "No solves"}
        </p>
        {strip && strip.aBars.length > 0 && (
          <div className="mt-2 flex h-[30px] items-end gap-[2px]" role="img" aria-label="Solves of the day; blue ones are faster than the 30 days before" data-testid="daily-day-bars">
            {strip.aBars.map((bar, i) => (
              <i
                key={i}
                className={`block max-w-3 min-w-px flex-1 rounded-[2px] ${bar.bFast ? "bg-accent" : "bg-muted/35"} ${bar.bDnf ? "opacity-50" : ""}`}
                style={{ height: `${bar.nHeight * 100}%` }}
                data-fast={bar.bFast ? "true" : undefined}
              />
            ))}
          </div>
        )}
        {day && !bAll && !bCountsOnly && (
          <div className="mt-2 grid grid-cols-2 gap-2 font-mono">
            {(
              [
                ["MEAN", fmt(day.nMeanMs), false],
                ["BEST SINGLE", formatStat(day.nBestMs, nDp, true), true],
                ["BEST AO5", fmt(day.nBestAo5Ms), false],
                ["BEST AO12", fmt(day.nBestAo12Ms), false],
              ] as const
            ).map(([sLabel, sValue, bGradient]) => (
              <div key={sLabel} className="rounded-lg bg-surface px-2.5 py-1.5">
                <span className="block font-sans text-[11px] font-medium text-muted">{sLabel}</span>
                <b className={`text-lg ${bGradient && sValue !== "-" ? S_GRADIENT_TEXT : ""}`}>{sValue}</b>
              </div>
            ))}
          </div>
        )}
        {!day && <p className="py-2 text-sm text-muted">Nothing solved on this day.</p>}
        {day && (
          <div className="mt-2 flex items-center justify-end gap-2">
            {sExportError && (
              <span className="text-[13px] text-warn-12" role="alert">
                {sExportError}
              </span>
            )}
            <button
              type="button"
              className="flex items-center gap-1.5 rounded-full bg-surface px-3 py-1 text-[13px] font-medium text-accent-text"
              onClick={exportDay}
              data-testid="daily-export"
            >
              <ShareIcon width="14" height="14" aria-hidden="true" />
              Export day (CSV)
            </button>
          </div>
        )}
      </StatsBlock>

      <StatsBlock sTitle="LAST 7 DAYS" nHeight={140} sTestId="daily-week">
        <div className="mt-2 grid flex-1 grid-cols-7 items-end gap-1.5">
          {aWeek.map((sKey) => {
            const nCount = mDays.get(sKey)?.nCount ?? 0;
            return (
              <div key={sKey} className="flex h-full flex-col items-center justify-end gap-0.5 text-[11px] text-muted">
                <span className="font-mono">{nCount}</span>
                <i className="block w-full rounded-t-[5px] rounded-b-[2px] bg-linear-to-b from-gradient-from to-gradient-to" style={{ height: `${Math.max(3, (nCount / nWeekMax) * 62)}px` }} />
                <span>{keyDate(sKey).toLocaleDateString("en-GB", { weekday: "narrow" })}</span>
              </div>
            );
          })}
        </div>
      </StatsBlock>
    </div>
  );
}
