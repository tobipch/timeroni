"use client";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { heatByRank, shiftKey, yearHeatmapKeys } from "@/lib/stats/daily";
import { formatLongTime, type AccountOverview } from "@/lib/stats/overview";
import { A_MONTHS, A_WEEKDAYS } from "@/lib/stats/timeGroups";
import { Card, countText, dateText, keyDate, Pills, S_BIG } from "./parts";

const A_LEVEL_BG = ["bg-surface-2", "heat-1", "heat-2", "heat-3", "heat-4"];
const M_ARROWS: Record<string, number> = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 };

const yearOf = (sKey: string) => Number(sKey.slice(0, 4));

/** Every day of a year as a heatmap, with the current and the longest streak of days with solves. */
export function PracticeDays({ overview }: { overview: AccountOverview }) {
  const { mDays, sToday, longestDays, nStreakDays } = overview;
  const nThisYear = yearOf(sToday);
  const [nYear, setYear] = useState(nThisYear);
  const [sPicked, setPicked] = useState<string | null>(null);
  const elScroll = useRef<HTMLDivElement>(null);
  const aYears = useMemo(() => [...new Set([...mDays.keys()].map(yearOf)).add(nThisYear)].sort((a, b) => a - b), [mDays, nThisYear]);
  const aKeys = useMemo(() => yearHeatmapKeys(nYear, sToday), [nYear, sToday]);
  const level = useMemo(() => heatByRank(aKeys.map((sKey) => (sKey ? (mDays.get(sKey)?.nCount ?? 0) : 0))), [aKeys, mDays]);
  // The shown day: the picked one, else today or the last day with solves of an earlier year.
  const sDay = sPicked ?? (nYear === nThisYear ? sToday : ([...mDays.keys()].filter((s) => yearOf(s) === nYear).sort().at(-1) ?? `${nYear}-12-31`));
  const day = mDays.get(sDay);

  // This year opens at today (phones show about five months), earlier years at January.
  useEffect(() => {
    const el = elScroll.current;
    if (!el) return;
    const elToday = nYear === nThisYear ? el.querySelector<HTMLElement>(`[data-day="${sToday}"]`) : null;
    el.scrollLeft = elToday ? elToday.offsetLeft - el.clientWidth + 30 : 0;
  }, [nYear, nThisYear, sToday]);

  const onKeyDown = (e: KeyboardEvent) => {
    const nStep = M_ARROWS[e.key];
    if (nStep === undefined) return;
    e.preventDefault();
    const sNext = shiftKey(sDay, nStep);
    if (yearOf(sNext) !== nYear || sNext > sToday) return;
    setPicked(sNext);
    elScroll.current?.querySelector<HTMLElement>(`[data-day="${sNext}"]`)?.focus();
  };

  return (
    <Card
      sTitle="Practice days"
      bWide
      sTestId="account-days"
      aside={
        <Pills
          sLabel="Year"
          aOptions={aYears.map((n) => ({ value: n, sText: String(n) }))}
          value={nYear}
          onChange={(n) => {
            setYear(n);
            setPicked(null);
          }}
        />
      }
    >
      <div className="mb-3 flex gap-7 text-sm text-muted">
        <p>
          <b className={`${S_BIG} text-[30px] text-fg`} data-testid="account-day-streak">
            {nStreakDays}
          </b>
          {nStreakDays === 1 ? "day" : "days"} in a row now
        </p>
        <p>
          <b className={`${S_BIG} text-[30px] text-fg`}>{longestDays.nDays}</b>
          {longestDays.nDays === nStreakDays ? "is your longest streak" : `longest streak, until ${dateText(keyDate(longestDays.sEnd))}`}
        </p>
      </div>
      <div ref={elScroll} className="relative overflow-x-auto p-[3px]">
        <div className="grid min-w-[790px] auto-cols-[minmax(12px,1fr)] grid-flow-col grid-rows-7 gap-[3px] pt-5" onKeyDown={onKeyDown}>
          {aKeys.map((sKey, i) => {
            if (!sKey) return <span key={`empty-${i}`} />;
            const nCount = mDays.get(sKey)?.nCount ?? 0;
            const date = keyDate(sKey);
            return (
              <button
                key={sKey}
                type="button"
                data-day={sKey}
                tabIndex={sKey === sDay ? 0 : -1}
                aria-pressed={sKey === sDay}
                aria-label={`${dateText(date)}: ${countText(nCount, "solve")}`}
                className={`aspect-square rounded-[3px] ${A_LEVEL_BG[level(nCount)]} ${sKey === sDay ? "outline-2 outline-offset-1 outline-fg" : ""}`}
                onClick={() => setPicked(sKey)}
              />
            );
          })}
        </div>
        <MonthLabels aKeys={aKeys} />
      </div>
      <p className="mt-2 text-[15px]" role="status" data-testid="account-day">
        <b>
          {A_WEEKDAYS[keyDate(sDay).getDay()]} {dateText(keyDate(sDay))}
        </b>
        : {day ? `${countText(day.nCount, "solve")}, ${formatLongTime(day.nSolvingMs)} with the timer running` : "no solves"}
      </p>
    </Card>
  );
}

/** Month names above the week that holds their first day. */
function MonthLabels({ aKeys }: { aKeys: readonly (string | null)[] }) {
  const nWeeks = Math.ceil(aKeys.length / 7);
  return (
    <div aria-hidden="true" className="pointer-events-none absolute top-[3px] left-[3px] h-4 w-[max(784px,calc(100%-6px))] text-[13px] leading-4 text-muted">
      {aKeys.map((sKey, i) =>
        sKey?.endsWith("-01") ? (
          <span key={sKey} className="absolute" style={{ left: `${(Math.floor(i / 7) / nWeeks) * 100}%` }}>
            {A_MONTHS[Number(sKey.slice(5, 7)) - 1]}
          </span>
        ) : null,
      )}
    </div>
  );
}
