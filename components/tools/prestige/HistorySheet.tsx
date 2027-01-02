"use client";
import { Fragment } from "react";
import { S_SHEET_CARD } from "@/components/tools/RoomParts";
import type { MpTexts } from "@/lib/prestige/i18n";
import { getEvent, type EventId } from "@/lib/scramble/events";
import { averageOf, eventOf, roundedSeconds, roundInfo, stretchStart, type MpRound, type SegmentStats } from "@/lib/prestige/rules";

interface Props {
  t: MpTexts;
  rounds: readonly MpRound[];
  /** First rounds of the room's stories (Root and PB start over there). */
  aStarts: readonly number[];
  /** The room's event now. */
  event: EventId;
  /** Root, PB and rounds of the current stretch. */
  stats: SegmentStats;
  nRounds: number;
}

const N_SUMMANDS_MAX = 4;

function Divider({ sText }: { sText: string }) {
  return (
    <li className="flex items-center gap-2 py-2.5 text-[13px] font-extrabold text-mp-root">
      <i className="h-px flex-1 bg-current" />
      {sText}
      <i className="h-px flex-1 bg-current" />
    </li>
  );
}

/** Every round of the room, newest first, with its sum; the marks show where Root and PB started over. */
export function HistorySheet({ t, rounds, aStarts, event, stats, nRounds }: Props) {
  const aNewest = rounds.map((round, i) => ({ round, info: roundInfo(rounds, i, aStarts), previous: rounds[i - 1] })).reverse();
  const last = rounds.at(-1);
  const eventMark = (sEvent: string) => t.dividerEvent(getEvent(sEvent as EventId).name);
  // A story or an event that has no round yet: its mark is the first line.
  const bFresh = nRounds === 0 && last !== undefined && aStarts.some((n) => n > last.n);
  /** Rounds before this one belong to an earlier Root / PB. */
  const nCurrentFrom = rounds[rounds.length - nRounds]?.n ?? Infinity;
  return (
    <div className="flex flex-col gap-3">
      <dl className="grid grid-cols-3 gap-2 text-center" data-testid="mp-rootpb">
        {(
          [
            ["Root", stats.nRoot, "text-mp-root"],
            ["PB", stats.nPb, "text-accent-text"],
            [t.rounds, nRounds, ""],
          ] as const
        ).map(([sLabel, nValue, sColor]) => (
          <div key={sLabel} className="flex flex-col-reverse rounded-[18px] bg-surface-2 py-2.5">
            <dt className="text-[13px] text-muted">{sLabel}</dt>
            <dd className={`font-mono text-3xl leading-tight font-extrabold ${sColor}`}>{nValue ?? "\u2013"}</dd>
          </div>
        ))}
      </dl>
      {aNewest.length > 0 && (
        <ul className={S_SHEET_CARD} data-testid="mp-history">
          {bFresh && <Divider sText={eventOf(last) === event ? t.dividerStory : eventMark(event)} />}
          {aNewest.map(({ round, info, previous }) => {
            const sMark = previous === undefined ? null : eventOf(previous) !== eventOf(round) ? eventMark(eventOf(round)) : stretchStart(aStarts, round.n) > previous.n ? t.dividerStory : previous.roster !== round.roster ? t.dividerLineup : null;
            const sTag = info?.event === "rootPlanted" ? "Root" : info?.event === "root" ? "ROOT!" : info?.event === "pb" ? "PB" : null;
            const nAverage = averageOf(round.entries);
            return (
              <Fragment key={round.n}>
                <li className={`flex min-h-9 items-center gap-2 border-t border-muted/20 first:border-t-0 ${round.n < nCurrentFrom ? "opacity-70" : ""}`}>
                  <span className="w-7 shrink-0 font-mono text-muted">{round.n}</span>
                  <span className="min-w-0 flex-1 truncate">
                    {round.entries.length <= N_SUMMANDS_MAX ? round.entries.map((e) => roundedSeconds(e.ms) ?? "DNF").join(" + ") : nAverage === null ? "DNF" : `${t.average} ${nAverage.toFixed(2)}`}
                  </span>
                  {sTag && <span className={`rounded-full px-2 text-[13px] font-extrabold ${sTag === "PB" ? "bg-[#dfe5fb] text-[#2f4a9e]" : "bg-[#fbe3bd] text-[#6b4205]"}`}>{sTag}</span>}
                  <b className="min-w-10 text-right font-mono text-[19px]">{info?.nSum ?? "West Sahara"}</b>
                </li>
                {sMark && <Divider sText={sMark} />}
              </Fragment>
            );
          })}
        </ul>
      )}
    </div>
  );
}
