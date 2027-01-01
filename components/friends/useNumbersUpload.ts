"use client";
import { useEffect } from "react";
import { getDataStore } from "@/lib/data/client";
import type { Sharing } from "@/lib/friends/sharing";
import { isHidden, type FriendsNow } from "@/lib/friends/view";
import { useRecords } from "@/lib/records/client";
import { readNumbers } from "./ownNumbers";
import type { FriendsHook } from "./useFriends";

const S_KEY = "timeroni.friends.numbers";
const N_EVERY_MS = 3_600_000;
/** After the start, so it does not compete with it. */
const N_DELAY_MS = 8000;

/** When this device last sent them, and for which choice of sessions; null = unknown. */
function readLast(): { nAt: number; sFor: string } | null {
  try {
    const [sAt, sFor] = (localStorage.getItem(S_KEY) ?? "").split("|");
    return sAt ? { nAt: Number(sAt), sFor: sFor ?? "" } : null;
  } catch (cause: unknown) {
    // Storage blocked: sent once per visit and hour.
    console.warn("Friends: storage not readable", cause);
    return null;
  }
}

/** The next look sends them, however long ago the last time was. */
function forgetLast(): void {
  try {
    localStorage.removeItem(S_KEY);
  } catch (cause: unknown) {
    // Storage blocked: nothing is remembered anyway.
    console.warn("Friends: storage not writable", cause);
  }
}

/** Sends the own bests for the ranking about once an hour and after a PB (`nPbs`), as long as they are shared and somebody can see them. */
export function useNumbersUpload(now: FriendsNow | null, send: FriendsHook["send"], isBusy: () => boolean, nPbs: number): void {
  const records = useRecords();
  const prefs = now?.prefs ?? null;
  const bWanted = now !== null && now.friends.length > 0 && prefs !== null && prefs.bNumbers && !isHidden(prefs, now.nNow);
  const sSharing = bWanted ? JSON.stringify({ aPrivate: prefs.aPrivate, aShared: prefs.aShared }) : "";
  const sFor = bWanted ? `${now.sMe},${sSharing}` : "";
  useEffect(() => {
    if (!bWanted) {
      // Turned on again: sent again at once (the server forgot them).
      forgetLast();
      return;
    }
    if (nPbs > 0) forgetLast();
    let nSent = 0;
    let nTimeout = 0;
    const plan = (nMs: number) => {
      nTimeout = window.setTimeout(() => void run(), nMs);
    };
    const run = async () => {
      if (isBusy() || document.visibilityState === "hidden") return plan(N_DELAY_MS);
      const last = readLast();
      const nAt = Math.max(nSent, last?.sFor === sFor ? last.nAt : 0);
      if (Date.now() - nAt < N_EVERY_MS) return plan(N_EVERY_MS - (Date.now() - nAt));
      nSent = Date.now();
      try {
        send({ action: "numbers", numbers: await readNumbers(JSON.parse(sSharing) as Sharing, records) });
        localStorage.setItem(S_KEY, `${nSent}|${sFor}`);
      } catch (cause: unknown) {
        getDataStore().logError("Friends numbers", String(cause));
      }
      plan(N_EVERY_MS);
    };
    plan(N_DELAY_MS);
    return () => window.clearTimeout(nTimeout);
  }, [bWanted, sFor, sSharing, send, isBusy, records, nPbs]);
}
