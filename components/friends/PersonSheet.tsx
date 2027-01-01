"use client";
import { Fragment, useEffect, useState } from "react";
import { ChevronRightIcon } from "@/components/Icons";
import { Segmented } from "@/components/tools/RoomParts";
import { S_LINK } from "@/components/tools/play/parts";
import { A_NUMBERS, OPEN_PREFS, type Doing, type NumberKind, type Numbers } from "@/lib/friends/protocol";
import { agoText, M_KIND_NAME, stateText } from "@/lib/friends/view";
import { pbText } from "@/lib/play/texts";
import { DNF } from "@/lib/stats/average";
import { shiftKey, dayKey, weekdayOf } from "@/lib/stats/daily";
import { statLabel } from "@/lib/stats/customAverages";
import { formatStat } from "@/lib/stats/format";
import { A_TIMED_EVENTS } from "@/lib/scramble/events";
import { getSettings } from "@/lib/settings/settings";
import { formatAverageMs, formatMs, formatResult, type TimePrecision } from "@/lib/timer/time";
import type { FriendsApi } from "./api";
import { useOwnNumbers } from "./ownNumbers";
import { S_LABEL } from "./parts";

const M_NUMBER_NAME: Record<NumberKind, string> = { single: "Single", ao5: "ao5", month: "Month", official: "Official" };
export const A_NUMBER_OPTIONS = A_NUMBERS.map((k) => [k, M_NUMBER_NAME[k]] as const);
const S_ACTION = "min-h-11 shrink-0 rounded-xl bg-accent px-4 text-[15px] font-semibold text-white disabled:bg-surface-2 disabled:text-muted";
const A_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** One number of one event. */
export function numberText(numbers: Numbers | null | undefined, sEvent: string, kind: NumberKind, nDp: 2 | 3): { nMs: number | null; sText: string } {
  const nMs = numbers?.events[sEvent as "333"]?.[kind] ?? null;
  return { nMs, sText: nMs === null ? "-" : kind === "single" ? formatMs(nMs, nDp) : formatAverageMs(nMs, nDp) };
}

/** Event by event, the faster one of the two stands out; folded away while there are times to look at. */
function Compare({ sName, theirs, api, bStartOpen }: { sName: string; theirs: Numbers; api: FriendsApi; bStartOpen: boolean }) {
  const [kind, setKind] = useState<NumberKind>("ao5");
  const [bOpen, setOpen] = useState(bStartOpen);
  const mine = useOwnNumbers(api.now.prefs ?? OPEN_PREFS);
  const aEvents = A_TIMED_EVENTS.filter((e) => theirs.events[e.id as "333"]);
  if (aEvents.length === 0) return null;
  return (
    <details className="group mt-4 border-y border-muted/20" open={bOpen} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 font-semibold [&::-webkit-details-marker]:hidden">
        {sName} and you
        <ChevronRightIcon className="shrink-0 rotate-90 text-muted group-open:-rotate-90" />
      </summary>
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
    </details>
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

/** The last times, newest first, each with the averages this friend chose; a tap on one shows its scramble. */
function Times({ sName, doing, nDp }: { sName: string; doing: Doing; nDp: TimePrecision }) {
  const [sOpen, setOpen] = useState<string | null>(null);
  const time = (s: Doing["log"][number]) => (
    <>
      {formatResult(s.ms, s.pen, nDp)}
      {s.bPb && <span className="sr-only"> PB</span>}
    </>
  );
  return (
    <table className="mt-3 w-full table-fixed text-right font-mono text-base leading-none tabular-nums [&_td]:border-t [&_td]:border-muted/20 [&_td]:py-2" aria-label={`Last times of ${sName}, newest first`} data-testid="friends-times">
      <thead className="font-sans text-[13px] text-muted [&_th]:pb-1.5 [&_th]:font-medium">
        <tr>
          <th scope="col" className="text-left">
            Time
          </th>
          {doing.aStats.map((sId) => (
            <th key={sId} scope="col">
              {statLabel(sId)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {[...doing.log].reverse().map((s) => (
          <Fragment key={s.id}>
            <tr className={s.scramble ? "cursor-pointer" : ""} onClick={() => s.scramble && setOpen(sOpen === s.id ? null : s.id)}>
              <td className={`text-left font-semibold ${s.bPb ? "text-pb-text" : ""}`}>
                {/* The whole row takes the tap, the button is for keyboard and screen reader. */}
                {s.scramble ? (
                  <button type="button" aria-expanded={sOpen === s.id}>
                    {time(s)}
                  </button>
                ) : (
                  time(s)
                )}
              </td>
              {doing.aStats.map((sId, i) => {
                const avg = s.aAvg[i] ?? null;
                return (
                  <td key={sId} className="text-muted">
                    {formatStat(avg === "dnf" ? DNF : avg, nDp)}
                  </td>
                );
              })}
            </tr>
            {s.scramble && sOpen === s.id && (
              <tr>
                <td colSpan={1 + doing.aStats.length} className="border-t-0! pt-0! text-left text-[15px] leading-snug">
                  <p className="rounded-lg bg-surface-2 px-3 py-2 break-words whitespace-pre-line" data-testid="friends-scramble">
                    {s.scramble}
                  </p>
                </td>
              </tr>
            )}
          </Fragment>
        ))}
      </tbody>
    </table>
  );
}

/** One friend: what they solve now, a challenge, their last times, and how the two compare. */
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
  const bCanAsk = friend.bAsks && room?.kind !== "race";
  const bTimes = doing?.event != null && doing.log.length > 0;
  const theirs = friend.bHidden ? undefined : now.numbers?.[sId];
  const aPbs = api.aFeed.filter((i) => i.k === "pb" && i.pid === sId).slice(-2).reverse();
  const nLocal = now.nNow + now.nClockMs;
  return (
    <div data-testid="friends-person">
      <div className="-mt-2 flex items-center justify-between gap-3">
        <p className="min-w-0 text-[15px] text-muted">
          {stateText(friend, now.nNow)}
          {bTimes && doing.best !== null && (
            <span className="block">
              PB <b className="font-mono text-[17px] font-semibold text-fg">{formatMs(doing.best, nDp)}</b>
            </span>
          )}
        </p>
        <div className="flex shrink-0 gap-2">
          <button type="button" className="min-h-11 rounded-xl bg-surface-2 px-4 text-[15px] font-semibold" aria-label={`Message ${sName}`} onClick={() => api.open({ id: "chat", sId })}>
            Message
          </button>
          {room && room.kind !== "race" ? (
            <button type="button" className={S_ACTION} aria-label={`Join the ${M_KIND_NAME[room.kind]}`} onClick={() => room.kind !== "race" && api.goTo(room.kind, room.code)}>
              Join
            </button>
          ) : (
            <button type="button" className={S_ACTION} {...(bCanAsk ? { "aria-label": `Challenge ${sName}` } : {})} disabled={!bCanAsk} onClick={() => api.open({ id: "race", sId })}>
              {friend.bAsks ? "Challenge" : "No challenges"}
            </button>
          )}
        </div>
      </div>
      {aPbs.length > 0 && (
        <ul className="mt-2 text-[15px]" aria-label="Newest PBs">
          {aPbs.map(
            (i) =>
              i.k === "pb" && (
                <li key={i.id} className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 truncate">
                    {pbText(i.event, i.pbs)}
                    <span className="text-muted">, {agoText(now.mAt.get(i.n) ?? now.nNow, now.nNow)}</span>
                  </span>
                  <b className="font-mono font-semibold text-pb-text">{formatMs(i.pbs[0]?.ms ?? 0, nDp)}</b>
                </li>
              ),
          )}
        </ul>
      )}
      {friend.bHidden && <p className="mt-4 text-[15px] text-muted">{sName} keeps times, PBs and when they are online private. You can still play together. In a race you see the times of that race.</p>}
      {bTimes && <Times sName={sName} doing={doing} nDp={nDp} />}
      {theirs && <Week aWeek={theirs.aWeek} nNow={nLocal} />}
      {theirs && <Compare sName={sName} theirs={theirs} api={api} bStartOpen={!bTimes} />}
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
          {bAsked ? now.chats.some((c) => c.id === sId) ? `Really remove ${sName} and the chat?` : `Really remove ${sName}?` : "Remove"}
        </button>
      </div>
    </div>
  );
}
