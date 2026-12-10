import * as z from "zod/mini";
import { A_PLL_NAMES } from "./pll";

/*
 * Alg Trainer state (device only, localStorage; not synced): the set in use, the chosen cases per set,
 * options and the last times per case. Times are kept apart from the normal sessions. PLL keeps its
 * first keys (aSelected, times under the bare case name) so older data stays valid.
 */

const S_KEY = "timeroni.algtrainer.v1";
export const N_TIMES_KEPT = 50;
/** Mean over this many of a case's newest times (picker, weighting). */
const N_RECENT = 12;

const caseNames = z.array(z.string().check(z.maxLength(32))).check(z.maxLength(500));

const trainerSchema = z.object({
  sSet: z.catch(z.string().check(z.regex(/^[a-z0-9]{2,8}$/)), "pll"),
  aSelected: z.catch(caseNames, [...A_PLL_NAMES]),
  /** Chosen cases of the other sets (a set without an entry uses its default). */
  mSelected: z.catch(z.record(z.string().check(z.regex(/^[a-z0-9]{2,8}$/)), caseNames), {}),
  bAuf: z.catch(z.boolean(), true),
  bWeighted: z.catch(z.boolean(), true),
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
  const sFirst = aCases[0]?.sGroup;
  return aCases.filter((c) => c.sGroup === sFirst).map((c) => c.sName);
}

export function withSelected(state: TrainerState, sSet: string, aNames: string[]): TrainerState {
  return sSet === "pll" ? { ...state, aSelected: aNames } : { ...state, mSelected: { ...state.mSelected, [sSet]: aNames } };
}

/** Newest first; at most N_TIMES_KEPT. sCase is a times key (timesKey). */
export function addTime(state: TrainerState, sCase: string, nMs: number): TrainerState {
  return { ...state, mTimes: { ...state.mTimes, [sCase]: [nMs, ...(state.mTimes[sCase] ?? [])].slice(0, N_TIMES_KEPT) } };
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
