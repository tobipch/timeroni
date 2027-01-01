"use client";
import { useEffect } from "react";
import { CheckCircleFillIcon } from "@/components/Icons";
import type { GoalNews } from "@/lib/goals/client";
import { goalTitle } from "@/lib/goals/goals";
import { A_EVENTS } from "@/lib/scramble/events";
import { formatMs } from "@/lib/timer/time";

/**
 * Goals tool: a pop-up at the top of the timer when a solve reaches a goal (once per goal and day).
 * A tap closes it; it is hidden during an attempt by the timer's chrome rule (data-phase).
 */
export function GoalToast({ news, onDismiss }: { news: GoalNews; onDismiss: () => void }) {
  useEffect(() => {
    const nTimeout = window.setTimeout(onDismiss, 5000);
    return () => window.clearTimeout(nTimeout);
  }, [news, onDismiss]);

  const [first] = news.aDone;
  if (!first) return null;
  const sEvent = A_EVENTS.find((e) => e.id === first.event)?.name ?? first.event;
  const bAll = news.nDoneToday === news.nTotal;
  const sTitle = news.aDone.length > 1 ? `${news.aDone.length} goals reached` : `Goal reached: ${goalTitle(first, (n) => formatMs(n, 2))}`;
  // One time goal: how many solves it took.
  const sAfter = news.aDone.length === 1 && news.nReachedAfter !== null ? ` · after ${news.nReachedAfter} ${news.nReachedAfter === 1 ? "solve" : "solves"}` : "";
  const sText = bAll ? (news.nTotal === 1 ? `${sEvent}${sAfter || " · done for today"}` : `${sAfter ? sEvent + sAfter + " · all" : "All"} ${news.nTotal} goals done today`) : `${sEvent}${sAfter} · ${news.nDoneToday} of ${news.nTotal} goals done today`;
  return (
    <button
      type="button"
      role="status"
      data-testid="goal-toast"
      className="hide-when-active rise-in fixed top-[calc(env(safe-area-inset-top)+10px)] left-1/2 z-40 flex w-[min(92vw,420px)] -translate-x-1/2 items-center gap-3 rounded-2xl border border-black/10 bg-surface px-3 py-2.5 text-left shadow-lg dark:border-white/10"
      onClick={onDismiss}
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ready text-white">
        <CheckCircleFillIcon width="22" height="22" />
      </span>
      <span className="min-w-0">
        <b className="block truncate">{sTitle}</b>
        <span className="block text-sm text-muted">{sText}</span>
      </span>
    </button>
  );
}
