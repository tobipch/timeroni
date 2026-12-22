"use client";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { CloseIcon } from "@/components/Icons";
import { getDataStore, useData } from "@/lib/data/client";
import { getFeedbackHint, isFeedbackDue, markFeedbackDismissed, N_FEEDBACK_MIN_SOLVES, readFeedbackState, setFeedbackHint, subscribeFeedbackHint } from "@/lib/feedback/hint";
import { FeedbackForm } from "./FeedbackForm";

const N_THANKS_MS = 4000;

async function isDueNow(): Promise<boolean> {
  const store = getDataStore();
  const { sessions, deletedSessions } = store.getSnapshot();
  const nFirstUseAt = Math.min(...[...sessions, ...deletedSessions].map((s) => s.createdAt));
  const elHtml = document.documentElement;
  if (!navigator.onLine || elHtml.dataset.zen !== undefined || elHtml.dataset.solving !== undefined) return false;
  if (!Number.isFinite(nFirstUseAt) || !isFeedbackDue(readFeedbackState(), nFirstUseAt, Date.now())) return false;
  const nTotal = Object.values(await store.getSolveCounts()).reduce((n, nCount) => n + nCount, 0);
  // An attempt may have started while the solves were counted.
  return nTotal >= N_FEEDBACK_MIN_SOLVES && elHtml.dataset.solving === undefined;
}

/**
 * Feedback banner on the timer screen (user request 2026-12-22, variant "B": the text field is in the banner).
 * Decided when the app is opened or comes back to the front; gone with the next solve. Last banner of the
 * shell: any other one hides it (.feedback-hint in globals.css).
 */
export function FeedbackHint() {
  const sPath = usePathname();
  const { status } = useData();
  const bShown = useSyncExternalStore(subscribeFeedbackHint, getFeedbackHint, () => false);
  const [bSent, setSent] = useState(false);

  useEffect(() => {
    if (status !== "ready") return;
    const check = () => {
      if (document.visibilityState !== "visible") return;
      isDueNow()
        .then((bDue) => bDue && setFeedbackHint(true))
        .catch((error: unknown) => getDataStore().logError("Feedback", String(error)));
    };
    check();
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, [status]);

  useEffect(() => {
    if (!bSent) return;
    const id = window.setTimeout(() => {
      setFeedbackHint(false);
      setSent(false);
    }, N_THANKS_MS);
    return () => window.clearTimeout(id);
  }, [bSent]);

  if (sPath !== "/" || !bShown) return null;
  const dismiss = () => {
    if (!bSent) markFeedbackDismissed(Date.now());
    setFeedbackHint(false);
    setSent(false);
  };
  return (
    <section
      aria-label="Feedback"
      data-testid="feedback-hint"
      className="app-banners feedback-hint fixed inset-x-3 bottom-[calc(66px+env(safe-area-inset-bottom))] z-[28] mx-auto max-w-xl rounded-[14px] border border-surface-2 bg-surface p-3.5 text-sm shadow-lg"
    >
      <div className="flex items-start gap-2">
        <p role="status" className="min-w-0 flex-1 leading-snug">
          <b className="block text-[15px] font-semibold">{bSent ? "Thank you!" : "What would you improve?"}</b>
          <span className="text-[13px] text-muted">{bSent ? "We read every message." : "What is missing or annoys you?"}</span>
        </p>
        <button type="button" aria-label="Dismiss" className="-mt-1 -mr-1.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted" onClick={dismiss}>
          <CloseIcon />
        </button>
      </div>
      {!bSent && (
        <div className="mt-2">
          <FeedbackForm bCompact onSent={() => setSent(true)} />
        </div>
      )}
    </section>
  );
}
