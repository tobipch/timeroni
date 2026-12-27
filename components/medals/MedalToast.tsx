"use client";
import { useEffect } from "react";
import { A_MEDAL_TIERS, type Medal } from "@/lib/medals/medals";
import { MedalImage } from "./MedalImage";

const N_SHOW_MS = 7000;

/**
 * "Medals on the timer" (setting, off by default): a solve turned a medal into the next metal. The old medal
 * flips to the new one. A tap closes it; an attempt hides it (data-phase).
 */
export function MedalToast({ aMedals, onDismiss }: { aMedals: readonly Medal[]; onDismiss: () => void }) {
  useEffect(() => {
    const nTimeout = window.setTimeout(onDismiss, N_SHOW_MS);
    return () => window.clearTimeout(nTimeout);
  }, [aMedals, onDismiss]);
  const [medal] = aMedals;
  if (!medal) return null;
  const nBefore = medal.aSteps.findLastIndex((s, i) => s !== null && i < medal.nTier);
  const nMore = aMedals.length - 1;
  return (
    <button
      type="button"
      role="status"
      data-testid="medal-toast"
      className="hide-when-active rise-in fixed top-[calc(env(safe-area-inset-top)+10px)] left-1/2 z-40 flex w-[min(92vw,420px)] -translate-x-1/2 items-center gap-4 overflow-hidden rounded-2xl border border-black/10 bg-surface px-4 pb-3 text-left shadow-lg dark:border-white/10"
      onClick={onDismiss}
    >
      <span className="grid w-[84px] shrink-0 [&>*]:[grid-area:1/1]">
        <MedalImage medal={medal} nTier={nBefore} sClassName="medal-flip-out" />
        <MedalImage medal={medal} sClassName="medal-flip-in" />
      </span>
      <span className="min-w-0 pt-3">
        <b className="block text-[17px] leading-tight">
          {medal.sName}: {A_MEDAL_TIERS[medal.nTier]}
        </b>
        <span className="mt-1 block text-sm">{medal.aSteps[medal.nTier]?.sText}</span>
        {nMore > 0 && <span className="block text-sm text-muted">{nMore === 1 ? "And 1 more medal" : `And ${nMore} more medals`}</span>}
      </span>
    </button>
  );
}
