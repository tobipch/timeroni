"use client";
import { useState } from "react";
import { fitFontSize } from "@/components/fitText";
import { PuzzleIcon } from "@/components/PuzzleIcon";
import { useRecords } from "@/lib/records/client";
import { formatRecord } from "@/lib/records/records";
import type { EventId } from "@/lib/scramble/events";
import { usePrecision } from "@/lib/settings/settings";
import { effectiveMs } from "@/lib/stats/average";
import { formatStat, precisionFor } from "@/lib/stats/format";
import { formatMulti } from "@/lib/stats/multi";
import type { EventOverview } from "@/lib/stats/overview";
import { BestTrend } from "./BestTrend";
import { Card, countText, dateText, eventName, formatCount, monthText } from "./parts";

function barrierText(nMs: number): string {
  const nSeconds = nMs / 1000;
  return `sub ${nSeconds >= 60 ? `${Math.floor(nSeconds / 60)}:${String(nSeconds % 60).padStart(2, "0")}` : nSeconds}`;
}

/** The official WCA single next to the bests at home; nothing signed out or while the records are unknown. */
function OfficialLine({ event }: { event: EventOverview }) {
  const records = useRecords();
  // Only WCA events have official results.
  if (!records?.personal || !records.events[event.event]) return null;
  const nOfficial = records.personal[event.event]?.single;
  const nBeaten = nOfficial === undefined ? 0 : event.aWcaSingles.filter((n) => n < nOfficial).length;
  return (
    <p className="mt-3 rounded-xl bg-surface-2 px-3.5 py-3 text-[15px]" data-testid="account-official">
      {nOfficial === undefined ? (
        `No official ${eventName(event.event)} single yet.`
      ) : (
        <>
          Your official WCA single is <b>{formatRecord(nOfficial, "single", event.event)}</b>.{" "}
          {nBeaten === 0 ? "You have not beaten it at home yet." : `You beat it at home ${nBeaten === 1 ? "once" : `${formatCount(nBeaten)} times`}.`}
        </>
      )}
    </p>
  );
}

function Bests({ event }: { event: EventOverview }) {
  const nDp = precisionFor(event.event, usePrecision());
  const sName = eventName(event.event);
  const sBest = !event.best ? "-" : event.best.multi ? formatMulti(event.best) : formatStat(effectiveMs(event.best), nDp, true);
  const aValues = [{ sLabel: event.best?.multi ? "Best result" : "Single", sValue: sBest }, ...event.aAverages.map((a) => ({ sLabel: a.sLabel, sValue: formatStat(a.nMs, nDp) }))];
  // One size for all: the longest value decides.
  const sLongest = aValues.reduce((s, v) => (v.sValue.length > s.length ? v.sValue : s), "");
  return (
    <Card sTitle={`${sName} bests`} bWide sTestId="account-bests" aside={<span className="text-sm text-muted">{`${countText(event.nCount, "solve")} since ${dateText(new Date(event.nFirstAt))}`}</span>}>
      <dl className="grid grid-cols-4 gap-x-3">
        {aValues.map(({ sLabel, sValue }) => (
          <div key={sLabel} className={`@container min-w-0 ${event.best?.multi ? "col-span-4" : ""}`}>
            <dt className="text-sm text-muted">{sLabel}</dt>
            <dd className="flex h-8 items-center font-mono leading-tight font-bold whitespace-nowrap tabular-nums" style={{ fontSize: fitFontSize(sLongest, 24) }}>
              {sValue}
            </dd>
          </div>
        ))}
      </dl>
      {!event.best && <p className="mt-3 text-[15px] text-muted">No best yet: only finished solves with a competition scramble count here.</p>}
      <OfficialLine event={event} />
      <div className="mt-4 grid gap-x-9 gap-y-5 md:grid-cols-2">
        {event.aMonthMeans.length >= 2 && <BestTrend event={event} sName={sName} nDp={nDp} />}
        {event.aBarriers.length > 0 && (
          <div>
            <h3 className="mb-1 text-[17px] font-bold">Barriers broken</h3>
            {event.aBarriers.map((b) => (
              <div key={b.nMs} className="grid min-h-10 grid-cols-[76px_minmax(0,1fr)_136px] items-center gap-3 text-[15px]">
                <b className="font-mono whitespace-nowrap">{barrierText(b.nMs)}</b>
                <span aria-hidden="true" className="h-2.5 overflow-hidden rounded-full bg-surface-2">
                  <span className="block h-full bg-ready" style={{ width: `${b.nShare * 100}%` }} />
                </span>
                <span className="text-right whitespace-nowrap tabular-nums">
                  {b.nShare > 0 && b.nShare < 0.01 ? "<1" : Math.round(b.nShare * 100)}% <span className="text-sm text-muted">first {monthText(b.nFirstAt)}</span>
                </span>
              </div>
            ))}
            <p className="mt-1 text-sm text-muted">Share of your last {countText(event.nRecent, "solve")} under each barrier.</p>
          </div>
        )}
      </div>
    </Card>
  );
}

/** Solves per event; the chosen one with its bests, the way down of the single and the barriers. */
export function EventBests({ aEvents }: { aEvents: readonly EventOverview[] }) {
  const [sPicked, setPicked] = useState<EventId | null>(null);
  const event = aEvents.find((e) => e.event === sPicked) ?? aEvents[0];
  if (!event) return null;
  const nMost = aEvents[0]?.nCount ?? 1;
  return (
    <>
      <Card sTitle="Your events" sTestId="account-events">
        <div role="group" aria-label="Event" className="flex flex-col gap-0.5">
          {aEvents.map((e) => (
            <button
              key={e.event}
              type="button"
              aria-pressed={e === event}
              className={`grid min-h-[46px] w-full grid-cols-[24px_80px_minmax(0,1fr)_auto] items-center gap-2.5 rounded-[10px] px-2 text-left ${e === event ? "bg-surface-2" : ""}`}
              onClick={() => setPicked(e.event)}
            >
              <PuzzleIcon event={e.event} nSize={24} />
              <span>{eventName(e.event)}</span>
              <span aria-hidden="true" className="h-3 min-w-1 rounded-full bg-accent" style={{ width: `${(e.nCount / nMost) * 100}%` }} />
              <span className="min-w-[3.4rem] text-right font-mono text-[15px] font-semibold tabular-nums">{formatCount(e.nCount)}</span>
            </button>
          ))}
        </div>
        {aEvents.length > 1 && <p className="mt-2.5 text-sm text-muted">Pick an event to see its bests below.</p>}
      </Card>
      <Bests event={event} />
    </>
  );
}
