import { useSyncExternalStore } from "react";
import * as z from "zod/mini";
import { getDataStore } from "@/lib/data/client";
import { timeoutSignal } from "@/lib/platform/timeoutSignal";
import { isNews, officialPrsSchema, prKey, type OfficialPr } from "./prs";

/*
 * New official PRs on the device. The PRs of the record crowns (fetched once a day) say when something changed;
 * only then the server is asked which competition it was. Kept in localStorage, with what was congratulated.
 */

const S_KEY = "timeroni.officialPrs.v1";
const N_RETRY_MS = 10 * 60_000;
const N_TIMEOUT_MS = 30_000;
const N_MAX_SEEN = 200;

const stashSchema = z.object({
  sWcaId: z.string(),
  /** The PRs of the record crowns this answer belongs to. */
  sPersonal: z.string(),
  aPrs: officialPrsSchema.shape.aPrs,
  aSeen: z.array(z.string()),
});
type Stash = z.infer<typeof stashSchema>;

let stash: Stash | null | undefined;
let bInFlight = false;
let nFailedAt = 0;
const listeners = new Set<() => void>();

function readStash(): Stash | null {
  if (stash !== undefined) return stash;
  try {
    const parsed = stashSchema.safeParse(JSON.parse(localStorage.getItem(S_KEY) ?? "null"));
    stash = parsed.success ? parsed.data : null;
  } catch (error) {
    // Blocked storage or broken JSON: asked for again.
    console.warn("Official PRs not readable", error);
    stash = null;
  }
  return stash;
}

function writeStash(next: Stash): void {
  stash = next;
  try {
    localStorage.setItem(S_KEY, JSON.stringify(next));
  } catch (error) {
    // Full storage: the congratulation may come once more after a reload.
    console.warn("Official PRs not saved", error);
  }
  for (const listener of listeners) listener();
}

/** Asks for the new PRs when the official PRs changed since the last answer (or there is none yet). */
export async function refreshOfficialPrs(sWcaId: string, personal: object): Promise<void> {
  const sPersonal = JSON.stringify(personal);
  const old = readStash();
  if (bInFlight || (old?.sWcaId === sWcaId && old.sPersonal === sPersonal) || Date.now() - nFailedAt < N_RETRY_MS) return;
  bInFlight = true;
  try {
    const response = await fetch(`/api/records/prs?wca=${encodeURIComponent(sWcaId)}`, { cache: "no-store", signal: timeoutSignal(N_TIMEOUT_MS) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const { aPrs } = officialPrsSchema.parse(await response.json());
    // Read again: another tab or the dialog may have marked some as seen meanwhile.
    const now = readStash();
    writeStash({ sWcaId, sPersonal, aPrs, aSeen: now?.sWcaId === sWcaId ? now.aSeen : [] });
  } catch (error: unknown) {
    // Offline or the WCA unreachable: the next start asks again.
    nFailedAt = Date.now();
    if (navigator.onLine) getDataStore().logError("Official PRs", String(error));
  } finally {
    bInFlight = false;
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** What is stored for this profile; null = nothing known. */
export function useOfficialPrs(sWcaId: string | null | undefined): Stash | null {
  const current = useSyncExternalStore(subscribe, readStash, () => null);
  return current && current.sWcaId === sWcaId ? current : null;
}

export const recentPrs = (from: Stash | null, nNow: number): OfficialPr[] => from?.aPrs.filter((pr) => isNews(pr, nNow)) ?? [];
export const unseenPrs = (from: Stash | null, nNow: number): OfficialPr[] => recentPrs(from, nNow).filter((pr) => !from?.aSeen.includes(prKey(pr)));

export function markPrsSeen(aPrs: readonly OfficialPr[]): void {
  const now = readStash();
  if (now) writeStash({ ...now, aSeen: [...new Set([...now.aSeen, ...aPrs.map(prKey)])].slice(-N_MAX_SEEN) });
}
