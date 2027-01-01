import type { FeedEntry } from "@/lib/play/protocol";
import { eventName, goalText, listNames } from "@/lib/play/texts";
import { getScrambleType } from "@/lib/scramble/scrambleTypes";
import type { Ask, AskKind, Chat, Doing, Friend, FriendPrefs, FriendsState } from "./protocol";

/* What the friends look like on the screen: short names, the order of the list, texts. Pure. */

export const M_KIND_NAME: Record<AskKind, string> = { race: "Race", royale: "Battle royale", battle: "Cube Battle", prestige: "Manchester Prestige" };

/** First names; two with the same one keep their whole name. */
export function shortNames(aPeople: readonly { id: string; name: string }[]): Map<string, string> {
  const first = (s: string) => s.trim().split(/\s+/)[0] ?? s;
  const mCount = new Map<string, number>();
  for (const { name } of aPeople) mCount.set(first(name), (mCount.get(first(name)) ?? 0) + 1);
  return new Map(aPeople.map(({ id, name }) => [id, (mCount.get(first(name)) === 1 ? first(name) : name.trim()) || "Somebody"]));
}

export const isHidden = (prefs: FriendPrefs | null, nNow: number): boolean => prefs === null || prefs.hide === "on" || (prefs.hide === "day" && (prefs.nUntil ?? 0) > nNow);

/** Who waits in a room first (they want somebody to come), then as they are in the list. */
export const onlineFriends = (aFriends: readonly Friend[]): Friend[] => {
  const aOn = aFriends.filter((f) => f.bOnline);
  const isWaiting = (f: Friend) => f.doing?.room != null && f.doing.room.kind !== "race";
  return [...aOn.filter(isWaiting), ...aOn.filter((f) => !isWaiting(f))];
};

export const unreadCount = (aChats: readonly Chat[]): number => aChats.reduce((n, c) => n + c.nUnread, 0);

const N_MIN = 60_000;
const N_DAY = 1440;
/** "now", "25 min ago", "3 h ago", "yesterday", "4 days ago" */
export function agoText(nAt: number, nNow: number): string {
  const n = Math.round((nNow - nAt) / N_MIN);
  if (n < 1) return "now";
  if (n < 60) return `${n} min ago`;
  if (n < 12 * 60) return `${Math.round(n / 60)} h ago`;
  if (n < 1.6 * N_DAY) return "yesterday";
  return n < 30 * N_DAY ? `${Math.round(n / N_DAY)} days ago` : "a while ago";
}

/** "PLL": what somebody practises with scrambles that are not WCA ones (user request 2027-01-01); null = WCA. */
export const practiceName = (doing: Pick<Doing, "type"> | null): string | null => getScrambleType(doing?.type)?.name ?? null;
/** "3x3" or "3x3, PLL" */
export const practiceText = (sEvent: string, doing: Pick<Doing, "type">): string => [eventName(sEvent), practiceName(doing)].filter(Boolean).join(", ");

export function stateText(f: Friend, nNow: number): string {
  if (f.bHidden) return "Activity hidden";
  if (!f.bOnline) return f.nSeenAt === null ? "Not online" : `Here ${agoText(Math.min(f.nSeenAt, nNow - N_MIN), nNow)}`;
  const room = f.doing?.room;
  if (room) return room.kind === "race" ? "In a race" : `In a ${M_KIND_NAME[room.kind]}`;
  return f.doing?.event ? `Online, ${practiceText(f.doing.event, f.doing)}` : "Online";
}

/** "14:05", "Yesterday 14:05", "3 Jan, 14:05" (local time) */
export function messageTime(nAt: number, nNow: number): string {
  const d = new Date(nAt);
  const sTime = `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
  const today = new Date(nNow);
  const nDays = Math.round((new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / (N_DAY * N_MIN));
  return nDays <= 0 ? sTime : nDays === 1 ? `Yesterday ${sTime}` : `${d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}, ${sTime}`;
}

/** "Mia is in, Tim asked, Jan not now" */
export function asksText(aAsks: readonly Ask[], name: (sId: string) => string): string {
  const names = (answer: Ask["answer"]) => aAsks.filter((a) => a.answer === answer).map((a) => name(a.id));
  const [aYes, aOpen, aNo] = [names("yes"), names(""), names("no")];
  return [aYes.length > 0 && `${listNames(aYes)} ${aYes.length > 1 ? "are" : "is"} in`, aOpen.length > 0 && `${listNames(aOpen)} asked`, aNo.length > 0 && `${listNames(aNo)} not now`].filter(Boolean).join(", ");
}

/** "challenges you: 3x3, first to 3" */
export const askText = (ask: Ask): string =>
  ask.kind === "race" && ask.race ? `challenges you: ${eventName(ask.race.event)}, ${goalText({ type: "race", n: ask.race.n }).toLowerCase()}` : `invites you: ${M_KIND_NAME[ask.kind]}`;

/** The feed with short names, without people who are no friends any more or hide themselves now. */
export function shownFeed(aFeed: readonly FeedEntry[], sMe: string, aFriends: readonly Friend[], name: (sId: string) => string): FeedEntry[] {
  const mFriends = new Map(aFriends.map((f) => [f.id, f]));
  return aFeed
    .filter((e) => {
      if (e.pid === sMe) return true;
      const friend = mFriends.get(e.pid);
      return friend !== undefined && (!friend.bHidden || e.k === "re");
    })
    .map((e) => ({ ...e, name: name(e.pid) }));
}

const N_FEED_MAX = 300;

export interface FriendsNow extends Omit<FriendsState, "feed"> {
  feed: FeedEntry[];
  /** Entry number -> server time. */
  mAt: ReadonlyMap<number, number>;
  /** This device's clock minus the server's. */
  nClockMs: number;
  /** When an answer last brought something new (this device's clock). */
  nChangedAt: number;
  /** When the newest answer came (this device's clock). */
  nAnsweredAt: number;
}

/** An answer on top of what is known: the feed goes on, and who came online since is told in it. */
export function mergeFriends(old: FriendsNow | null, next: FriendsState, nLocalNow: number): FriendsNow {
  const nLast = old ? lastEntry(old) : 0;
  const aNew = next.feed.filter((f) => f.entry.n > nLast);
  const feed: FeedEntry[] = [...(old?.feed ?? []), ...aNew.map((f) => f.entry)];
  const mAt = new Map(old?.mAt);
  for (const f of aNew) mAt.set(f.entry.n, f.at);
  if (old) {
    const mBefore = new Map(old.friends.map((f) => [f.id, f.bOnline]));
    for (const f of next.friends) {
      if (!f.bOnline || mBefore.get(f.id) !== false) continue;
      // Between two numbers of the server: it only lives here.
      const n = (feed.at(-1)?.n ?? 0) + 0.0001;
      feed.push({ k: "sys", n, pid: f.id, name: f.name, text: "is online" });
      mAt.set(n, next.nNow);
    }
  }
  const bSame = old !== null && whatMoves(old) === whatMoves(next) && feed.length === old.feed.length;
  return { ...next, feed: feed.slice(-N_FEED_MAX), mAt, nClockMs: nLocalNow - next.nNow, nChangedAt: bSame ? old.nChangedAt : nLocalNow, nAnsweredAt: nLocalNow, numbers: next.numbers ?? old?.numbers };
}
/** Everything of an answer that somebody would notice, besides the feed. */
const whatMoves = ({ friends, asksIn, asksOut, chats, aRequests }: Omit<FriendsState, "feed">): string =>
  JSON.stringify([friends.map((f) => [f.id, f.bOnline, f.doing, f.nStartedAt]), asksIn, asksOut, chats, aRequests]);
/** Number of the newest entry the server knows. */
export const lastEntry = (now: Pick<FriendsNow, "feed">): number => Math.floor(now.feed.at(-1)?.n ?? 0);

export type Watch = "" | "panel" | "menu";
export interface PollNeeds {
  /** The menu is open; "panel" = it only stands beside the timer on a wide screen, often for hours. */
  watch: Watch;
  /** The own timer runs: answers are not shown before its end. */
  bRunning: boolean;
  /** Since somebody last touched this page. */
  nQuietMs: number;
}
/** So long without a touch nobody is looking. */
export const N_QUIET_MS = 10 * 60_000;
const N_AWAY_MS = 30 * 60_000;
/** After something new more is likely to come; an unanswered question is awaited most at its beginning. */
const N_LIVELY_MS = 60_000;

/**
 * Time between two requests. Every request counts for the hosting's free plan (docs/tools.md), so quick only while
 * somebody looks at something that moves.
 */
export function pollMs(now: FriendsNow | null, { watch, bRunning, nQuietMs }: PollNeeds): number {
  // Away for long: this person goes offline for the others, as with the app closed.
  if (nQuietMs >= N_AWAY_MS) return 300_000;
  if (!now) return 15_000;
  const nRest = now.friends.length > 0 ? 60_000 : 300_000;
  // Still online for the others (N_ONLINE_MS).
  if (bRunning || nQuietMs >= N_QUIET_MS) return nRest;
  const aOut = now.asksOut.filter((a) => a.answer === "");
  if (aOut.length > 0 || now.asksIn.length > 0) return aOut.some((a) => now.nNow - a.at < N_LIVELY_MS) ? 4000 : 10_000;
  const bOnline = now.friends.some((f) => f.bOnline);
  if (watch) return now.nAnsweredAt - now.nChangedAt < N_LIVELY_MS ? (watch === "menu" ? 4000 : 8000) : bOnline ? 10_000 : 20_000;
  return bOnline ? 20_000 : nRest;
}
