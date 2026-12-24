import { useSyncExternalStore } from "react";
import * as z from "zod/mini";
import { versusSessionSchema, type VersusResult, type VersusSession } from "./model";

/**
 * Versus sessions in localStorage (this device only). Invalid entries are skipped and logged, never
 * written back over: a failed parse keeps the stored text untouched until the next successful save.
 */
const S_KEY = "timeroni.versus.v1";

interface VersusState {
  aSessions: VersusSession[];
  sActiveId: string | null;
  /** Last write failed (quota, private mode): shown in the tool. */
  bSaveFailed: boolean;
}

const storedSchema = z.object({ aSessions: z.array(z.unknown()), sActiveId: z.nullable(z.string()) });

let state: VersusState = { aSessions: [], sActiveId: null, bSaveFailed: false };
let bLoaded = false;
const listeners = new Set<() => void>();
const S_EMPTY: VersusState = { aSessions: [], sActiveId: null, bSaveFailed: false };

function load(): void {
  if (bLoaded || typeof window === "undefined") return;
  bLoaded = true;
  readStorage();
  // Another tab saved a session: take it over, or the next change here would write this tab's old copy over it.
  window.addEventListener("storage", (e) => {
    if (e.key !== S_KEY && e.key !== null) return;
    // Each tab keeps its own open session.
    const { sActiveId } = state;
    state = S_EMPTY;
    readStorage();
    state = { ...state, sActiveId: state.aSessions.some((s) => s.id === sActiveId) ? sActiveId : null };
    for (const listener of listeners) listener();
  });
}

function readStorage(): void {
  try {
    const sRaw = window.localStorage.getItem(S_KEY);
    if (!sRaw) return;
    const parsed = storedSchema.parse(JSON.parse(sRaw));
    const aSessions: VersusSession[] = [];
    for (const raw of parsed.aSessions) {
      const one = versusSessionSchema.safeParse(raw);
      if (one.success) aSessions.push(one.data);
      else console.error("Skipped an invalid versus session:", one.error.message);
    }
    state = { aSessions, sActiveId: aSessions.some((s) => s.id === parsed.sActiveId) ? parsed.sActiveId : null, bSaveFailed: false };
  } catch (error: unknown) {
    console.error("Could not read versus sessions:", error);
  }
}

function commit(next: Omit<VersusState, "bSaveFailed">): void {
  let bSaveFailed = false;
  try {
    window.localStorage.setItem(S_KEY, JSON.stringify({ aSessions: next.aSessions, sActiveId: next.sActiveId }));
  } catch (error: unknown) {
    console.error("Could not save versus sessions:", error);
    bSaveFailed = true;
  }
  state = { ...next, bSaveFailed };
  for (const listener of listeners) listener();
}

export function getVersusState(): VersusState {
  load();
  return state;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useVersus(): VersusState {
  return useSyncExternalStore(subscribe, getVersusState, () => S_EMPTY);
}

const now = () => Date.now();
const patchSession = (sId: string, patch: (s: VersusSession) => VersusSession) => {
  const current = getVersusState();
  commit({ ...current, aSessions: current.aSessions.map((s) => (s.id === sId ? { ...patch(s), updatedAt: now() } : s)) });
};

export function createVersusSession(input: { name: string; players: [string, string]; event: string; scrambleType?: string; nTarget: number | null }): VersusSession {
  const session: VersusSession = versusSessionSchema.parse({ id: crypto.randomUUID(), ...input, rounds: [], createdAt: now(), updatedAt: now() });
  const current = getVersusState();
  commit({ ...current, aSessions: [session, ...current.aSessions], sActiveId: session.id });
  return session;
}

export function openVersusSession(sId: string | null): void {
  commit({ ...getVersusState(), sActiveId: sId });
}

export function deleteVersusSession(sId: string): void {
  const current = getVersusState();
  commit({ aSessions: current.aSessions.filter((s) => s.id !== sId), sActiveId: current.sActiveId === sId ? null : current.sActiveId });
}

/** Opens a round with this scramble, unless the newest round is still open (then nothing changes). */
export function startRound(sSessionId: string, sScramble: string): void {
  patchSession(sSessionId, (s) => {
    const last = s.rounds[s.rounds.length - 1];
    if (last && (!last.results[0] || !last.results[1])) return s;
    return { ...s, rounds: [...s.rounds, { id: crypto.randomUUID(), scramble: sScramble, results: [null, null], createdAt: now() }] };
  });
}

/** Records (or corrects) a player's result in a round. */
export function setRoundResult(sSessionId: string, sRoundId: string, nPlayer: 0 | 1, result: VersusResult): void {
  patchSession(sSessionId, (s) => ({
    ...s,
    rounds: s.rounds.map((r) => {
      if (r.id !== sRoundId) return r;
      const results: [VersusResult | null, VersusResult | null] = [...r.results];
      results[nPlayer] = result;
      return { ...r, results };
    }),
  }));
}

/** For tests: forget the in-memory state so the next read loads localStorage again. */
export function resetVersusStoreForTests(): void {
  bLoaded = false;
  state = { aSessions: [], sActiveId: null, bSaveFailed: false };
}
