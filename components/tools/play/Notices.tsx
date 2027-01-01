"use client";
import { useEffect } from "react";
import { CloseIcon } from "@/components/Icons";
import type { FeedItem } from "@/lib/play/feed";
import { pbText } from "@/lib/play/texts";
import { formatMs, type TimePrecision } from "@/lib/timer/time";

const N_STRIP_MS = 5000;

interface PbProps {
  item: Extract<FeedItem, { k: "pb" }>;
  sMe: string;
  nDp: TimePrecision;
  onClose: (n: number) => void;
}

/** Somebody set a PB while a race is on the screen: one line at the top (never during an own attempt). */
export function PbNotice({ item, sMe, nDp, onClose }: PbProps) {
  const { n } = item;
  useEffect(() => {
    const nTimeout = window.setTimeout(() => onClose(n), N_STRIP_MS);
    return () => window.clearTimeout(nTimeout);
  }, [n, onClose]);
  const first = item.pbs[0];
  if (!first) return null;
  return (
    <section className="rise-in fixed inset-x-0 top-[max(6px,env(safe-area-inset-top))] z-50 mx-auto flex h-[52px] w-[min(544px,calc(100%-16px))] items-center gap-2.5 rounded-[14px] bg-[#ffd45c] pr-12 pl-3.5 text-[#1a1400]" role="status" data-testid="play-pb">
      <p className="min-w-0 flex-1 truncate font-semibold">{`${item.pid === sMe ? "You" : item.name} set a PB: ${pbText(item.event, item.pbs)}`}</p>
      <span className="font-mono text-[22px] font-bold">{formatMs(first.ms, nDp)}</span>
      <button type="button" className="absolute top-0 right-0 grid h-12 w-12 place-items-center" aria-label="Close" onClick={() => onClose(n)}>
        <CloseIcon />
      </button>
    </section>
  );
}
