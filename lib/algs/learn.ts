import * as z from "zod/mini";

/*
 * Learn mode of the Alg Trainer (user request, approved prototype 2026-12-23): a few new cases a day, and every
 * case comes back just before it would be forgotten. The state is part of the synced settings; days are whole
 * numbers (local calendar day, "Day Starts At" respected), so it stays small and safe across time zones.
 */

/** Days until a case returns, per level. Level 0: asked (again) today. */
export const A_GAP_DAYS = [0, 1, 3, 7, 14, 30] as const;
export const N_TOP_LEVEL = A_GAP_DAYS.length - 1;
/** From this level on a case counts as learned; it still comes back now and then. */
export const N_LEARNED_LEVEL = 4;
export const N_MAX_NEW_PER_DAY = 10;

/** [level, day it is due, day of the last answer (0 = not shown yet), day it was started] */
export type LearnEntry = readonly [nLevel: number, nDue: number, nLast: number, nFirst: number];
/** Per case, "set:case" (the set's key in the picker, so One Handed is learned on its own). */
export type LearnState = Readonly<Record<string, LearnEntry>>;

const entrySchema = z.tuple([
  z.number().check(z.int(), z.gte(0), z.lte(N_TOP_LEVEL)),
  z.number().check(z.int(), z.gte(0), z.lte(200_000)),
  z.number().check(z.int(), z.gte(0), z.lte(200_000)),
  z.number().check(z.int(), z.gte(0), z.lte(200_000)),
]);

/** Settings field: invalid entries are dropped one by one, never the whole progress. */
export const learnStateSchema = z.catch(
  z.pipe(
    z.record(z.string(), z.unknown()),
    z.transform((m) => {
      const out: Record<string, LearnEntry> = {};
      for (const [sKey, raw] of Object.entries(m).slice(0, 3000)) {
        const parsed = entrySchema.safeParse(raw);
        if (parsed.success && /^[a-z0-9]{2,8}:.{1,40}$/.test(sKey)) out[sKey] = parsed.data;
      }
      return out;
    }),
  ),
  {},
);

export const learnKey = (sSet: string, sCase: string): string => `${sSet}:${sCase}`;

/** The day as a whole number (days since 1970 in the local calendar). */
export function learnDay(nNow: number, nDayStartHour: number): number {
  const date = new Date(nNow - nDayStartHour * 3_600_000);
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000;
}

export type LearnRating = "forgot" | "slow" | "knew";

/** The level after an answer: forgotten starts again, slow stays, known goes one up. */
export function nextLevel(nLevel: number, rating: LearnRating): number {
  if (rating === "forgot") return 0;
  return rating === "slow" ? Math.max(1, nLevel) : Math.min(N_TOP_LEVEL, nLevel + 1);
}

export function rate(entry: LearnEntry | undefined, rating: LearnRating, nToday: number): LearnEntry {
  const nLevel = nextLevel(entry?.[0] ?? 0, rating);
  return [nLevel, nToday + (A_GAP_DAYS[nLevel] ?? 0), nToday, entry?.[3] ?? nToday];
}

/** A new case was shown with its algorithm: it is asked today. */
export function shown(entry: LearnEntry | undefined, nToday: number): LearnEntry {
  return [0, nToday, nToday, entry?.[3] ?? nToday];
}

/** "Learn it today": comes in the next session, shown with its algorithm first. */
export const planned = (nToday: number): LearnEntry => [0, nToday, 0, nToday];

/** "I know this one": counts as learned and is asked in two weeks. */
export const known = (entry: LearnEntry | undefined, nToday: number): LearnEntry => [N_LEARNED_LEVEL, nToday + A_GAP_DAYS[N_LEARNED_LEVEL], nToday, entry?.[3] ?? 0];

export interface LearnPlan {
  /** Cases shown for the first time, in the set's order. */
  aNew: string[];
  /** Cases to repeat, longest due first. */
  aRepeat: string[];
  nLearned: number;
  /** Cases nobody has started yet (also the ones in aNew). */
  nFresh: number;
  /** Day of the next case when nothing is left today; null when no case is waiting. */
  nNextDay: number | null;
}

export function learnPlan(state: LearnState, sSet: string, aCases: readonly string[], nPerDay: number, nToday: number): LearnPlan {
  const aNew: string[] = [];
  const aFresh: string[] = [];
  const aRepeat: { s: string; nDue: number }[] = [];
  let nLearned = 0;
  let nStartedToday = 0;
  let nNextDay: number | null = null;
  for (const s of aCases) {
    const entry = state[learnKey(sSet, s)];
    if (!entry) {
      aFresh.push(s);
      continue;
    }
    const [nLevel, nDue, nLast, nFirst] = entry;
    if (nLevel >= N_LEARNED_LEVEL) nLearned++;
    if (nFirst === nToday) nStartedToday++;
    if (nDue <= nToday) {
      if (nLast === 0) aNew.push(s);
      else aRepeat.push({ s, nDue });
    } else nNextDay = Math.min(nNextDay ?? nDue, nDue);
  }
  aNew.push(...aFresh.slice(0, Math.max(0, nPerDay - nStartedToday)));
  aRepeat.sort((a, b) => a.nDue - b.nDue);
  if (nNextDay === null && aFresh.length > 0 && nPerDay > 0) nNextDay = nToday + 1;
  return { aNew, aRepeat: aRepeat.map((r) => r.s), nLearned, nFresh: aFresh.length, nNextDay };
}

export interface LearnItem {
  sCase: string;
  /** Shown with its algorithm instead of asked. */
  bNew: boolean;
}

/** Today's cards: one new case, then two to repeat, and so on. */
export function learnQueue(plan: LearnPlan): LearnItem[] {
  const aNew = [...plan.aNew];
  const aRepeat = [...plan.aRepeat];
  const aQueue: LearnItem[] = [];
  while (aNew.length + aRepeat.length > 0) {
    aQueue.push(...aNew.splice(0, 1).map((sCase) => ({ sCase, bNew: true })), ...aRepeat.splice(0, 2).map((sCase) => ({ sCase, bNew: false })));
  }
  return aQueue;
}

/** A new case is asked two cards after it was shown (at the end when fewer are left). nAt: its own card. */
export function askLater(aQueue: readonly LearnItem[], nAt: number): LearnItem[] {
  const item = aQueue[nAt];
  if (!item) return [...aQueue];
  const nTo = Math.min(nAt + 3, aQueue.length);
  return [...aQueue.slice(0, nTo), { sCase: item.sCase, bNew: false }, ...aQueue.slice(nTo)];
}

/** Cases of every set that are due today (the line on the tool's tile). */
export function dueCount(state: LearnState, nToday: number, sSet?: string): number {
  return Object.entries(state).filter(([sKey, e]) => e[1] <= nToday && (sSet === undefined || sKey.startsWith(`${sSet}:`))).length;
}

/** Two devices: per case the newer answer counts, on the same day the higher level. */
export function mergeLearn(a: LearnState, b: LearnState): LearnState {
  const out: Record<string, LearnEntry> = { ...a };
  for (const [sKey, entry] of Object.entries(b)) {
    const own = out[sKey];
    if (!own || entry[2] > own[2] || (entry[2] === own[2] && entry[0] > own[0])) out[sKey] = entry;
  }
  return out;
}

export const sameLearn = (a: LearnState, b: LearnState): boolean => {
  const aKeys = Object.keys(a);
  return aKeys.length === Object.keys(b).length && aKeys.every((s) => a[s]?.every((n, i) => n === b[s]?.[i]) ?? false);
};

/** "tomorrow", "in 14 days". */
export function inDays(nDays: number): string {
  return nDays <= 0 ? "today" : nDays === 1 ? "tomorrow" : `in ${nDays} days`;
}
