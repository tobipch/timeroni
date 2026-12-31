"use client";
import { useEffect, useState } from "react";
import { foldFeed, type FeedItem } from "@/lib/play/feed";
import type { FeedEntry } from "@/lib/play/protocol";

const M_SHOW_MS: Record<"pb" | "msg" | "win", number> = { pb: 8000, msg: 6000, win: 6000 };
/** Of what came while nobody looked only the newest ones are shown, one after the other. */
const N_NOTICES_MAX = 3;

type Notice = Extract<FeedItem, { k: "pb" | "msg" | "win" }>;
const isNotice = (i: FeedItem): i is Notice => i.k !== "sys";

/**
 * What the friends' line says right now: the others' PBs, messages and race results, each for a few seconds.
 * `bRest`: nobody can see the line (another tab, the overview); time does not pass during an own attempt either.
 */
export function useNotice(aLog: readonly FeedEntry[], sMe: string, bRest: boolean, bSeen: boolean, isBusy: () => boolean): Notice | null {
  const nLast = aLog.at(-1)?.n ?? 0;
  const [nClosed, setClosed] = useState(nLast);
  // The overview shows them all.
  if (bSeen && nClosed < nLast) setClosed(nLast);
  const notice = foldFeed(aLog).filter(isNotice).filter((i) => i.n > nClosed && i.pid !== sMe).slice(-N_NOTICES_MAX)[0] ?? null;
  const n = notice?.n;
  const nShowMs = notice ? M_SHOW_MS[notice.k] : 0;
  useEffect(() => {
    if (n === undefined || bRest) return;
    let nTimeout = 0;
    const plan = () => {
      nTimeout = window.setTimeout(() => (isBusy() ? plan() : setClosed(n)), nShowMs);
    };
    plan();
    return () => window.clearTimeout(nTimeout);
  }, [n, nShowMs, bRest, isBusy]);
  return notice;
}
