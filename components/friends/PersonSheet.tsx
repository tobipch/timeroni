"use client";
import { useEffect, useState } from "react";
import { Segmented } from "@/components/tools/RoomParts";
import { S_BIG_BUTTON, S_LINK } from "@/components/tools/play/parts";
import { A_NUMBERS, OPEN_PREFS, type NumberKind, type Numbers } from "@/lib/friends/protocol";
import { agoText, M_KIND_NAME, stateText } from "@/lib/friends/view";
import { resultMs } from "@/lib/play/game";
import { eventName, pbText } from "@/lib/play/texts";
import { DNF } from "@/lib/stats/average";
import { shiftKey, dayKey, weekdayOf } from "@/lib/stats/daily";
import { lastAverage } from "@/lib/stats/rolling";
import { A_TIMED_EVENTS } from "@/lib/scramble/events";
import { getSettings } from "@/lib/settings/settings";
import { formatAverageMs, formatMs, formatResult } from "@/lib/timer/time";
import type { FriendsApi } from "./api";
import { useOwnNumbers } from "./ownNumbers";
import { S_LABEL, S_QUIET_BUTTON } from "./parts";

const M_NUMBER_NAME: Record<NumberKind, string> = { single: "Single", ao5: "ao5", month: "Month", official: "Official" };
export const A_NUMBER_OPTIONS = A_NUMBERS.map((k) => [k, M_NUMBER_NAME[k]] as const);
const A_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** One number of one event. */
export function numberText(numbers: Numbers | null | undefined, sEvent: string, kind: NumberKind, nDp: 2 | 3): { nMs: number | null; sText: string } {
  const nMs = numbers?.events[sEvent as "333"]?.[kind] ?? null;
  return { nMs, sText: nMs === null ? "-" : kind === "single" ? formatMs(nMs, nDp) : formatAverageMs(nMs, nDp) };
}

/** Event by event, the faster one of the two stands out. */
function Compare({ sName, theirs, api }: { sName: string; theirs: Numbers; api: FriendsApi }) {
  const [kind, setKind] = useState<NumberKind>("ao5");
  const mine = useOwnNumbers(api.now.prefs ?? OPEN_PREFS);
  const aEvents = A_TIMED_EVENTS.filter((e) => theirs.events[e.id as "333"]);
  if (aEvents.length === 0) return null;
  return (
    <section aria-label={`${sName} and you`}>
      <p className={S_LABEL}>{sName} and you</p>
      <div className="flex">
        <Segmented sLabel="Compare" aOptions={A_NUMBER_OPTIONS} value={kind} onPick={setKind} sClassName="bg-surface-2 [&_button]:h-10" />
      </div>
      <table className="mt-1.5 w-full text-right [&_td]:border-t [&_td]:border-muted/20 [&_td]:py-2 [&_td]:font-mono [&_td]:text-[17px]">
        <thead className="text-sm text-muted [&_th]:py-1 [&_th]:font-medium">
          <tr>
            <th scope="col" className="text-left">
              Event
            </th>
            <th scope="col">{sName}</th>
            <th scope="col">You</th>
          </tr>
        </thead>
        <tbody>
          {aEvents.map((e) => {
            const a = numberText(theirs, e.id, kind, api.nDp);
            const b = numberText(mine, e.id, kind, api.nDp);
            const bFaster = a.nMs !== null && (b.nMs === null || a.nMs < b.nMs);
            return (
              <tr key={e.id}>
                <th scope="row" className="border-t border-muted/20 text-left font-normal">
                  {e.name}
                </th>
                <td className={bFaster ? "font-semibold" : "text-muted"}>{a.sText}</td>
                <td className={!bFaster && b.nMs !== null ? "font-semibold" : "text-muted"}>{b.sText}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

function Week({ aWeek, nNow }: { aWeek: readonly number[]; nNow: number }) {
  const nMost = Math.max(...aWeek, 1);
  const sToday = dayKey(nNow, getSettings().nDayStartHour);
  const sDay = (i: number) => A_DAYS[weekdayOf(shiftKey(sToday, i - aWeek.length + 1))] ?? "";
  return (
    <section>
      <p className={S_LABEL}>Solves this week, {aWeek.reduce((a, b) => a + b, 0)}</p>
      <div className="grid h-[66px] grid-cols-7 items-end gap-1.5" role="img" aria-label={aWeek.map((n, i) => `${sDay(i)} ${n}`).join(", ")}>
        {aWeek.map((n, i) => (
          <div key={i} className="flex h-full flex-col justify-end text-center text-[13px] text-muted">
            <i className={`mb-1 block min-h-0.5 rounded-[3px] ${i === aWeek.length - 1 ? "bg-fg" : "bg-muted/50"}`} style={{ height: `${(n / nMost) * 100}%` }} />
            {sDay(i)}
          </div>
        ))}
      </div>
    </section>
  );
}

/** One friend: what they solve now, a challenge, their scramble, and how the two compare. */
export function PersonSheet({ sId, api }: { sId: string; api: FriendsApi }) {
  const { now, nDp, send } = api;
  const friend = now.friends.find((f) => f.id === sId);
  const [bAsked, setAsked] = useState(false);
  const { request } = api;
  useEffect(() => {
    void request({ action: "ranking" });
  }, [request]);
  if (!friend) return <p className="text-muted">Not in your list any more.</p>;
  const sName = api.name(sId);
  const { doing } = friend;
  const room = doing?.room;
  const aValues = doing?.log.map(resultMs) ?? [];
  const last = doing?.log.at(-1);
  const average = (n: number) => {
    const nValue = lastAverage(aValues, n);
    return nValue === null ? "-" : nValue === DNF ? "DNF" : formatAverageMs(nValue, nDp);
  };
  const theirs = friend.bHidden ? undefined : now.numbers?.[sId];
  const aPbs = api.aFeed.filter((i) => i.k === "pb" && i.pid === sId).slice(-2).reverse();
  const nLocal = now.nNow + now.nClockMs;
  return (
    <div data-testid="friends-person">
      <p className="-mt-2 mb-3 text-[15px] text-muted">{stateText(friend, now.nNow)}</p>
      {doing?.event && last && (
        <dl className="mb-3.5 grid grid-cols-3">
          {(
            [
              ["PB", doing.best === null ? "-" : formatMs(doing.best, nDp)],
              ["ao5 now", average(5)],
              ["ao12 now", average(12)],
            ] as const
          ).map(([sLabel, sValue]) => (
            <div key={sLabel} className="border-l border-muted/20 pl-3 first:border-l-0 first:pl-0">
              <dt className="text-[13px] text-muted">{sLabel}</dt>
              <dd className="font-mono text-[21px] font-semibold">{sValue}</dd>
            </div>
          ))}
        </dl>
      )}
      {room && room.kind !== "race" ? (
        <button type="button" className={S_BIG_BUTTON} onClick={() => room.kind !== "race" && api.goTo(room.kind, room.code)}>
          Join the {M_KIND_NAME[room.kind]}
        </button>
      ) : (
        <button type="button" className={S_BIG_BUTTON} disabled={!friend.bAsks || room?.kind === "race"} onClick={() => api.open({ id: "race", sId })}>
          {!friend.bAsks ? `${sName} takes no challenges` : room ? `${sName} is in a race` : `Challenge ${sName}`}
        </button>
      )}
      {friend.bHidden && <p className="mt-4 text-[15px] text-muted">{sName} keeps times, PBs and when they are online private. You can still play together. In a race you see the times of that race.</p>}
      {last && doing?.scramble && doing.event && (
        <section>
          <p className={S_LABEL}>Scramble of the {formatResult(last.ms, last.pen, nDp)}</p>
          <p className="max-h-40 overflow-y-auto rounded-xl bg-surface-2 p-3 font-mono text-[15px] whitespace-pre-line">{doing.scramble}</p>
          <button type="button" className={`${S_QUIET_BUTTON} mt-2`} disabled={doing.event !== api.event} onClick={() => doing.scramble && api.tryScramble(doing.scramble)}>
            {doing.event === api.event ? "Try this scramble" : `To try the scramble, open ${eventName(doing.event)}`}
          </button>
        </section>
      )}
      {theirs && <Compare sName={sName} theirs={theirs} api={api} />}
      {aPbs.length > 0 && (
        <section>
          <p className={S_LABEL}>{aPbs.length === 1 ? "Newest PB" : "Newest PBs"}</p>
          <ul className="border-y border-muted/20">
            {aPbs.map(
              (i) =>
                i.k === "pb" && (
                  <li key={i.id} className="flex items-baseline justify-between gap-3 border-t border-muted/20 py-2 first:border-t-0">
                    <span>
                      {pbText(i.event, i.pbs)}
                      <small className="text-sm text-muted">, {agoText(now.mAt.get(i.n) ?? now.nNow, now.nNow)}</small>
                    </span>
                    <span className="font-mono text-[22px] font-bold text-pb-text">{formatMs(i.pbs[0]?.ms ?? 0, nDp)}</span>
                  </li>
                ),
            )}
          </ul>
        </section>
      )}
      {theirs && <Week aWeek={theirs.aWeek} nNow={nLocal} />}
      <div className="mt-3 flex flex-wrap justify-between gap-x-4">
        <button type="button" className={S_LINK} onClick={() => send({ action: "blind", id: sId, bOn: !friend.bBlind })}>
          {friend.bBlind ? `Show ${sName} my activity` : `Hide my activity from ${sName}`}
        </button>
        {/* Second tap: a wrong one must not end a friendship. */}
        <button
          type="button"
          className={S_LINK}
          onClick={() => {
            if (!bAsked) return setAsked(true);
            send({ action: "remove", id: sId });
            api.back();
          }}
        >
          {bAsked ? `Really remove ${sName}?` : "Remove"}
        </button>
      </div>
    </div>
  );
}
