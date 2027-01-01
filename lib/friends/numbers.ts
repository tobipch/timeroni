import type { Session, Solve } from "@/lib/db/schema";
import { eventHistory } from "@/lib/play/history";
import { isOfficialScramble } from "@/lib/records/records";
import { A_TIMED_EVENTS, type EventId } from "@/lib/scramble/events";
import { dayKey, shiftKey } from "@/lib/stats/daily";
import type { Numbers } from "./protocol";
import { isShared, type Sharing } from "./sharing";

/** More than ten hours is no time to compare (and the server takes none). */
const N_MAX_MS = 36_000_000;
const N_WEEK = 7;

interface Options {
  /** Which sessions count; the others stay private. */
  sharing: Sharing;
  /** Official averages in hundredths, by event. */
  official: Partial<Record<string, { average?: number | undefined }>> | undefined;
  nDayStartHour: number;
  nNow: number;
}

/** What the ranking and the comparison show: the bests per event over all sessions, and the solves of the last days. */
export function friendNumbers(aSolves: readonly Solve[], aSessions: readonly Session[], { sharing, official, nDayStartHour, nNow }: Options): Numbers {
  const mSessions = new Map(aSessions.filter((s) => !s.deleted && s.type !== "timeronly" && isShared(sharing, s.id)).map((s) => [s.id, s]));
  /** Event -> session -> its solves, oldest first (averages never mix sessions). */
  const mEvents = new Map<string, Map<string, Solve[]>>();
  const mDays = new Map<string, number>();
  const sToday = dayKey(nNow, nDayStartHour);
  for (const s of [...aSolves].sort((a, b) => a.createdAt - b.createdAt)) {
    if (s.deleted || !mSessions.has(s.sessionId)) continue;
    const sDay = dayKey(s.createdAt, nDayStartHour);
    mDays.set(sDay, (mDays.get(sDay) ?? 0) + 1);
    if (s.multi || !isOfficialScramble(s)) continue;
    const mOf = mEvents.get(s.event) ?? new Map<string, Solve[]>();
    mEvents.set(s.event, mOf);
    const aOf = mOf.get(s.sessionId);
    if (aOf) aOf.push(s);
    else mOf.set(s.sessionId, [s]);
  }
  const whole = (n: number | null | undefined): number | null => (n === null || n === undefined || n > N_MAX_MS ? null : Math.round(n));
  const events: Numbers["events"] = {};
  for (const { id } of A_TIMED_EVENTS as readonly { id: EventId }[]) {
    const nOfficial = official?.[id]?.average;
    const mOf = mEvents.get(id);
    if (!mOf && nOfficial === undefined) continue;
    const { bests, usual } = eventHistory([...(mOf?.values() ?? [])], nNow);
    events[id as keyof Numbers["events"]] = { single: whole(bests.single), ao5: whole(bests.ao5), month: usual?.src === "month" ? whole(usual.ms) : null, official: nOfficial === undefined ? null : whole(nOfficial * 10) };
  }
  return { events, aWeek: Array.from({ length: N_WEEK }, (_, i) => mDays.get(shiftKey(sToday, i - N_WEEK + 1)) ?? 0) };
}
