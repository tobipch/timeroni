import * as z from "zod/mini";
import { A_PLL_NAMES } from "./pll";
import { S_SQ1PBL_FIRST } from "./setNames";

/*
 * Alg Trainer state (device only, localStorage; not synced): the set in use, the chosen cases per set,
 * options and the last times per case. Times are kept apart from the normal sessions. PLL keeps its
 * first keys (aSelected, times under the bare case name) so older data stays valid.
 */

const S_KEY = "timeroni.algtrainer.v1";
export const N_TIMES_KEPT = 50;
/** Mean over this many of a case's newest times (picker, weighting). */
const N_RECENT = 12;

/** More than the largest set (Square-1 PBL: 967): a list over the limit would lose the whole choice. */
const N_NAMES_MAX = 2000;
const caseNames = z.array(z.string().check(z.maxLength(32))).check(z.maxLength(N_NAMES_MAX));
const setKey = z.string().check(z.regex(/^[a-z0-9]{2,8}$/));

/**
 * "Each case once" round (user request 2026-12-21): the cases still to come (shuffled, the next first) and
 * the ones done with their time. "Redo later" moves a done case back to the end.
 */
const roundSchema = z.object({
  aLeft: caseNames,
  aDone: z.array(z.object({ s: z.string().check(z.maxLength(32)), n: z.number().check(z.int(), z.gte(0), z.lte(3_600_000)) })).check(z.maxLength(N_NAMES_MAX)),
});
export type Round = z.infer<typeof roundSchema>;

const trainerSchema = z.object({
  sSet: z.catch(z.string().check(z.regex(/^[a-z0-9]{2,8}$/)), "pll"),
  aSelected: z.catch(caseNames, [...A_PLL_NAMES]),
  /** Chosen cases of the other sets (a set without an entry uses its default). */
  mSelected: z.catch(z.record(setKey, caseNames), {}),
  bAuf: z.catch(z.boolean(), true),
  bWeighted: z.catch(z.boolean(), true),
  bOnce: z.catch(z.boolean(), false),
  /** The running "each case once" round per set (finished rounds are dropped). */
  mRounds: z.catch(z.record(setKey, roundSchema), {}),
  /** The cases of the last attempts per set, newest first, so they can be deleted one after the other. */
  mLog: z.catch(z.record(setKey, caseNames), {}),
  mTimes: z.catch(z.record(z.string().check(z.maxLength(48)), z.array(z.number().check(z.int(), z.gte(0), z.lte(3_600_000))).check(z.maxLength(N_TIMES_KEPT))), {}),
});
export type TrainerState = z.infer<typeof trainerSchema>;

export function parseTrainer(raw: unknown): TrainerState {
  return trainerSchema.parse(typeof raw === "object" && raw !== null ? raw : {});
}

export function loadTrainer(): TrainerState {
  try {
    return parseTrainer(JSON.parse(localStorage.getItem(S_KEY) ?? "{}"));
  } catch (error) {
    // Broken JSON or blocked storage: start with the defaults (the next save replaces it).
    console.warn("Alg Trainer: stored state not readable", error);
    return parseTrainer({});
  }
}

/** Calls back when another tab saved the trainer's state: writing this tab's old copy later would drop its times. */
export function onTrainerSavedElsewhere(listener: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === S_KEY || e.key === null) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => window.removeEventListener("storage", onStorage);
}

export function saveTrainer(state: TrainerState): void {
  try {
    localStorage.setItem(S_KEY, JSON.stringify(state));
  } catch (error) {
    console.warn("Alg Trainer: state not saved", error);
  }
}

/** Where a case's times are kept: PLL under the bare name, other sets as "set:name". */
export function timesKey(sSet: string, sCase: string): string {
  return sSet === "pll" ? sCase : `${sSet}:${sCase}`;
}

/** Chosen cases of a set; without a choice yet: all of a small set, the first group of a large one. */
export function selectedOf(state: TrainerState, sSet: string, aCases: readonly { sName: string; sGroup: string }[]): string[] {
  const aNames = aCases.map((c) => c.sName);
  const aChosen = sSet === "pll" ? state.aSelected : state.mSelected[sSet];
  const aKept = aChosen?.filter((s) => aNames.includes(s));
  // A choice of renamed cases only (a set's data changed) falls back to the default; "None" stays empty.
  if (aChosen && aKept && (aKept.length > 0 || aChosen.length === 0)) return aKept;
  if (aCases.length <= 60) return aNames;
  const sFirst = sSet === "sq1pbl" ? S_SQ1PBL_FIRST : aCases[0]?.sGroup;
  return aCases.filter((c) => c.sGroup === sFirst).map((c) => c.sName);
}

export function withSelected(state: TrainerState, sSet: string, aNames: string[]): TrainerState {
  return sSet === "pll" ? { ...state, aSelected: aNames } : { ...state, mSelected: { ...state.mSelected, [sSet]: aNames } };
}

/** Newest first; at most N_TIMES_KEPT. sCase is a times key (timesKey). */
export function addTime(state: TrainerState, sCase: string, nMs: number): TrainerState {
  return { ...state, mTimes: { ...state.mTimes, [sCase]: [nMs, ...(state.mTimes[sCase] ?? [])].slice(0, N_TIMES_KEPT) } };
}

/** A finished attempt in the set in use: its time, and its place in the order of attempts. */
export function addAttempt(state: TrainerState, sCase: string, nMs: number): TrainerState {
  const { sSet } = state;
  return { ...addTime(state, timesKey(sSet, sCase), nMs), mLog: { ...state.mLog, [sSet]: [sCase, ...(state.mLog[sSet] ?? [])].slice(0, N_TIMES_KEPT) } };
}

export interface LastAttempt {
  sCase: string;
  nMs: number;
}

/** The newest attempt of the set in use that is not deleted. */
export function lastAttempt(state: TrainerState): LastAttempt | null {
  const sCase = state.mLog[state.sSet]?.[0];
  if (sCase === undefined) return null;
  const nMs = state.mTimes[timesKey(state.sSet, sCase)]?.[0];
  return nMs === undefined ? null : { sCase, nMs };
}

/** Was this attempt the round's last one? (Older attempts may be from before the round.) */
export function isLastOfRound(round: Round | null, last: LastAttempt): boolean {
  const done = round?.aDone.at(-1);
  return done?.s === last.sCase && done.n === last.nMs;
}

/** Deletes the newest attempt; the one before it is the newest then. */
export function dropLastAttempt(state: TrainerState): TrainerState {
  const last = lastAttempt(state);
  if (!last) return state;
  return { ...dropNewestTime(state, timesKey(state.sSet, last.sCase)), mLog: { ...state.mLog, [state.sSet]: (state.mLog[state.sSet] ?? []).slice(1) } };
}

export function recentMean(aTimes: readonly number[] | undefined): number | null {
  if (!aTimes || aTimes.length === 0) return null;
  const aRecent = aTimes.slice(0, N_RECENT);
  return aRecent.reduce((a, b) => a + b, 0) / aRecent.length;
}

/**
 * The next case of the pool: uniform, or weighted by the case's recent mean (slower cases come more often;
 * cases without times count as the slowest). Never the same case twice in a row when there is a choice.
 */
export function pickCase(state: TrainerState, sSet: string, aPool: readonly string[], sPrevious: string | null, rand: () => number = Math.random): string | null {
  if (aPool.length === 0) return null;
  const aChoices = aPool.length > 1 ? aPool.filter((s) => s !== sPrevious) : aPool;
  if (!state.bWeighted) return aChoices[Math.floor(rand() * aChoices.length)] ?? null;
  const aMeans = aChoices.map((s) => recentMean(state.mTimes[timesKey(sSet, s)]));
  const nSlowest = Math.max(1000, ...aMeans.map((n) => n ?? 0));
  const aWeights = aMeans.map((n) => (n ?? nSlowest) ** 2);
  let nRest = rand() * aWeights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < aChoices.length; i++) {
    nRest -= aWeights[i] as number;
    if (nRest < 0) return aChoices[i] ?? null;
  }
  return aChoices[aChoices.length - 1] ?? null;
}

/** A new round over the cases in a random order. */
export function newRound(aCases: readonly string[], rand: () => number = Math.random): Round {
  const aLeft = [...aCases];
  for (let i = aLeft.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [aLeft[i], aLeft[j]] = [aLeft[j] as string, aLeft[i] as string];
  }
  return { aLeft, aDone: [] };
}

export function withRound(state: TrainerState, sSet: string, round: Round | null): TrainerState {
  const mRounds = { ...state.mRounds };
  if (round) mRounds[sSet] = round;
  else delete mRounds[sSet];
  return { ...state, mRounds };
}

/**
 * The running round with the cases chosen now (user request: the count follows the choice): cases no longer
 * chosen are left out, done ones too. Null when no case is to come (a finished round is not continued).
 */
export function openRound(state: TrainerState, sSet: string, aSelected: Iterable<string>): Round | null {
  const round = state.mRounds[sSet];
  if (!round) return null;
  const chosen = new Set(aSelected);
  const aLeft = round.aLeft.filter((s) => chosen.has(s));
  return aLeft.length > 0 ? { aLeft, aDone: round.aDone.filter((d) => chosen.has(d.s)) } : null;
}

/** Cases chosen while a round runs come in it too, at random places; one it already has keeps its place or time. */
export function withRoundCases(state: TrainerState, sSet: string, aAdded: readonly string[], rand: () => number = Math.random): TrainerState {
  const round = state.mRounds[sSet];
  if (!round) return state;
  const known = new Set([...round.aLeft, ...round.aDone.map((d) => d.s)]);
  const aLeft = [...round.aLeft];
  for (const s of aAdded) if (!known.has(s)) aLeft.splice(Math.floor(rand() * (aLeft.length + 1)), 0, s);
  return withRound(state, sSet, { ...round, aLeft });
}

/** The case at the front was solved in nMs. */
export function roundSolved(round: Round, sCase: string, nMs: number): Round {
  const nAt = round.aLeft.indexOf(sCase);
  if (nAt < 0) return round;
  return { aLeft: round.aLeft.filter((_, i) => i !== nAt), aDone: [...round.aDone, { s: sCase, n: nMs }] };
}

/** "Redo later": the last done case goes back to the end of the round. */
export function roundRedo(round: Round): Round {
  const last = round.aDone[round.aDone.length - 1];
  if (!last) return round;
  return { aLeft: [...round.aLeft, last.s], aDone: round.aDone.slice(0, -1) };
}

/** Drops the newest time of a case (the attempt that is redone later). */
export function dropNewestTime(state: TrainerState, sKey: string): TrainerState {
  const aTimes = state.mTimes[sKey];
  if (!aTimes || aTimes.length === 0) return state;
  const mTimes = { ...state.mTimes };
  if (aTimes.length === 1) delete mTimes[sKey];
  else mTimes[sKey] = aTimes.slice(1);
  return { ...state, mTimes };
}

/** The cases of a finished round, slowest first. */
export function roundSummary(round: Round): { s: string; n: number }[] {
  return [...round.aDone].sort((a, b) => b.n - a.n);
}
