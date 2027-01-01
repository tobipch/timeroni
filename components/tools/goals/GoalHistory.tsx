"use client";
import { useEffect, useMemo, useState, useSyncExternalStore, type PointerEvent } from "react";
import { Modal } from "@/components/Modal";
import { getDataStore, useData } from "@/lib/data/client";
import { loadGoalDays } from "@/lib/goals/client";
import { goalTitle, type Goal } from "@/lib/goals/goals";
import { axisTop, bucketBar, goalBuckets, goalPeriods, summarizeGoalDays, type GoalBucket, type GoalDay, type GoalPeriod } from "@/lib/goals/history";
import { A_EVENTS } from "@/lib/scramble/events";
import { getServerSettings, getSettings, subscribeSettings } from "@/lib/settings/settings";
import { dayKey } from "@/lib/stats/daily";
import { formatStat, precisionFor } from "@/lib/stats/format";
import { formatMs } from "@/lib/timer/time";

const solves = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "solve" : "solves"}`;
const title = (goal: Goal) => goalTitle(goal, (n) => formatMs(n, 2));

/** How many solves a time goal took, day by day (docs/tools.md). */
export function GoalHistory({ goal, onClose }: { goal: Goal | null; onClose: () => void }) {
  return (
    <Modal sTitle={goal ? title(goal) : "History"} sSubtitle={goal ? A_EVENTS.find((e) => e.id === goal.event)?.name : undefined} bOpen={goal !== null} onClose={onClose} bSheet>
      {goal && <History key={goal.id} goal={goal} />}
    </Modal>
  );
}

function History({ goal }: { goal: Goal }) {
  const settings = useSyncExternalStore(subscribeSettings, getSettings, getServerSettings);
  const data = useData();
  const [aDays, setDays] = useState<GoalDay[] | null>(null);
  const [bFailed, setFailed] = useState(false);
  const [period, setPeriod] = useState<GoalPeriod>("30 days");
  const [sToday] = useState(() => dayKey(Date.now(), settings.nDayStartHour));

  useEffect(() => {
    let bCurrent = true;
    loadGoalDays(goal)
      .then((a) => {
        if (bCurrent) setDays(a);
      })
      .catch((error: unknown) => {
        getDataStore().logError("Goals", String(error));
        if (bCurrent) setFailed(true);
      });
    return () => {
      bCurrent = false;
    };
  }, [goal, data.solves]);

  const aPeriods = useMemo(() => goalPeriods(aDays ?? [], sToday), [aDays, sToday]);
  const aBuckets = useMemo(() => goalBuckets(aDays ?? [], period, sToday), [aDays, period, sToday]);
  const summary = useMemo(() => summarizeGoalDays(aBuckets.flatMap((b) => b.aDays), sToday), [aBuckets, sToday]);

  if (bFailed) return <p className="py-8 text-center text-muted" role="alert">The solves could not be read. Close this and try again.</p>;
  if (!aDays) return <p className="py-8 text-center text-muted">Loading</p>;
  if (aDays.length === 0) return <p className="py-8 text-center text-muted">No solves in the linked sessions yet.</p>;

  const valueText = (day: GoalDay) => (day.nValue === null ? "" : `, ${goal.type === "mean" ? "mean" : "best"} ${formatStat(day.nValue, precisionFor(goal.event, settings.nTimesDp), goal.type === "single")}`);
  /** What happened on a day, or in a week / month. */
  const resultText = (bucket: GoalBucket): string => {
    const [day] = bucket.aDays;
    if (!day) return "No solves";
    if (period === "30 days") {
      if (day.nReachedAfter !== null) return `Reached after ${solves(day.nReachedAfter)}`;
      return `${day.sKey === sToday ? "Not yet" : "Not reached"}: ${solves(day.nSolves)}${valueText(day)}`;
    }
    const s = summarizeGoalDays(bucket.aDays, sToday);
    if (s.nDays === 0) return "Not yet";
    return s.nAverage === null ? `Not reached, ${s.nDays} ${s.nDays === 1 ? "day" : "days"}` : `${s.nReached} of ${s.nDays} ${s.nDays === 1 ? "day" : "days"}, average ${solves(Math.round(s.nAverage))}`;
  };

  return (
    <div className="flex flex-col gap-4" data-testid="goal-history">
      {aPeriods.length > 1 && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Period">
          {aPeriods.map((p) => (
            <button key={p} type="button" aria-pressed={p === period} className={`rounded-full px-3 py-1.5 text-sm font-medium ${p === period ? "bg-accent text-white" : "bg-surface-2 text-muted"}`} onClick={() => setPeriod(p)}>
              {p}
            </button>
          ))}
        </div>
      )}
      <dl className="grid grid-cols-3 gap-3" data-testid="goal-history-summary">
        {(
          [
            ["Days reached", `${summary.nReached} of ${summary.nDays}`],
            ["Average solves", summary.nAverage === null ? "-" : String(Math.round(summary.nAverage))],
            ["Fewest solves", summary.nFewest === null ? "-" : String(summary.nFewest)],
          ] as const
        ).map(([sLabel, sValue]) => (
          <div key={sLabel} className="flex flex-col-reverse justify-end">
            <dt className="text-[13px] text-muted">{sLabel}</dt>
            <dd className="text-[22px] font-bold whitespace-nowrap">{sValue}</dd>
          </div>
        ))}
      </dl>
      <Chart key={period} aBuckets={aBuckets} resultText={resultText} />
      <ul className="flex flex-col divide-y divide-black/5 text-sm dark:divide-white/10" data-testid="goal-history-list">
        {aBuckets
          .filter((b) => b.aDays.length > 0)
          .reverse()
          .map((b) => (
            <li key={b.sKey} className="flex items-baseline justify-between gap-3 py-2">
              <span className="shrink-0 text-muted">{b.sLabel}</span>
              <span className={`text-right ${bucketBar(b)?.bReached ? "font-medium" : "text-muted"}`}>{resultText(b)}</span>
            </li>
          ))}
      </ul>
      <p className="text-xs text-muted">All days are measured against the goal as it is now: {title(goal)}.</p>
    </div>
  );
}

/** One bar per day, week or month; a finger, the mouse or the arrow keys read a bar in the line above. */
function Chart({ aBuckets, resultText }: { aBuckets: readonly GoalBucket[]; resultText: (bucket: GoalBucket) => string }) {
  const [nMarked, setMarked] = useState<number | null>(null);
  const aBars = aBuckets.map(bucketBar);
  const nTop = axisTop(Math.max(...aBars.map((b) => b?.nSolves ?? 0)));
  const nLast = aBuckets.length - 1;
  const marked = nMarked === null ? undefined : aBuckets[nMarked];

  const mark = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    setMarked(Math.min(nLast, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * aBuckets.length))));
  };

  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="flex min-h-5 flex-wrap items-center gap-x-4 gap-y-1 text-[13px]" data-testid="goal-history-readout">
        {marked ? (
          <span>
            <span className="text-muted">{marked.sLabel}:</span> {resultText(marked)}
          </span>
        ) : (
          <>
            <span className="flex items-center gap-1.5">
              <i className="h-2.5 w-2.5 rounded-[2px] bg-accent" aria-hidden="true" /> Solves until reached
            </span>
            <span className="flex items-center gap-1.5 text-muted">
              <i className="h-2.5 w-2.5 rounded-[2px] bg-muted/35" aria-hidden="true" /> Not reached, solves done
            </span>
          </>
        )}
      </figcaption>
      <div className="flex gap-2">
        <div
          className="relative flex h-36 flex-1 touch-pan-y items-end border-b border-indent-0"
          role="slider"
          tabIndex={0}
          aria-label="Solves per day, week or month"
          aria-valuemin={0}
          aria-valuemax={nLast}
          aria-valuenow={nMarked ?? nLast}
          aria-valuetext={`${(marked ?? aBuckets[nLast])?.sLabel}: ${resultText((marked ?? aBuckets[nLast]) as GoalBucket)}`}
          onPointerDown={mark}
          onPointerMove={mark}
          onPointerLeave={(e) => {
            // The mouse only hovers; a finger leaves its mark.
            if (e.pointerType === "mouse") setMarked(null);
          }}
          onKeyDown={(e) => {
            const nStep = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
            if (nStep === 0) return;
            e.preventDefault();
            setMarked((n) => Math.min(nLast, Math.max(0, (n ?? nLast + 1) + nStep)));
          }}
          data-testid="goal-history-chart"
        >
          {[0.5, 1].map((n) => (
            <span key={n} className="pointer-events-none absolute inset-x-0 border-t border-indent-0" style={{ bottom: `${n * 100}%` }} aria-hidden="true" />
          ))}
          {aBars.map((bar, i) => (
            <span key={aBuckets[i]?.sKey} className={`relative flex h-full min-w-0 flex-1 items-end justify-center px-px ${i === nMarked ? "bg-muted/15" : ""}`}>
              {bar && <i className={`block w-full max-w-5 rounded-t-[3px] ${bar.bReached ? "bg-accent" : "bg-muted/35"}`} style={{ height: `max(3px, ${(bar.nSolves / nTop) * 100}%)` }} data-reached={bar.bReached} />}
            </span>
          ))}
        </div>
        <div className="relative w-7 text-[11px] text-muted" aria-hidden="true">
          {[0, 0.5, 1].map((n) => (
            <span key={n} className="absolute right-0 translate-y-1/2" style={{ bottom: `${n * 100}%` }}>
              {(n * nTop).toLocaleString("en-US")}
            </span>
          ))}
        </div>
      </div>
      <div className="mr-9 flex justify-between text-[11px] text-muted" aria-hidden="true">
        {[...new Set([0, Math.floor(nLast / 2), nLast])].map((i) => (
          <span key={i}>{aBuckets[i]?.sShort}</span>
        ))}
      </div>
    </figure>
  );
}
