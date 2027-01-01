"use client";
import { useEffect, useRef, type ReactNode } from "react";

/* Small pieces of the races, the Battle royale and the friends. */

export const S_FIELD = "h-12 w-full min-w-0 rounded-xl border border-muted/25 bg-surface px-3.5 text-[17px]";
export const S_LINK = "min-h-11 shrink-0 px-1 text-[15px] font-medium text-accent-text";
export const S_BIG_BUTTON = "min-h-[50px] w-full rounded-[13px] bg-accent px-4 text-[17px] font-semibold text-white disabled:opacity-50";

/** Text that changes with the clock, written past React; it rests during an own attempt. */
export function Clock({ text, isBusy, nEveryMs = 100, sClassName }: { text: (nNow: number) => string; isBusy: () => boolean; nEveryMs?: number; sClassName?: string }) {
  const el = useRef<HTMLSpanElement>(null);
  const textRef = useRef(text);
  const busyRef = useRef(isBusy);
  useEffect(() => {
    textRef.current = text;
    busyRef.current = isBusy;
  });
  useEffect(() => {
    const write = () => {
      if (el.current && !busyRef.current()) el.current.textContent = textRef.current(Date.now());
    };
    write();
    const nInterval = window.setInterval(write, nEveryMs);
    return () => window.clearInterval(nInterval);
  }, [nEveryMs]);
  return <span ref={el} className={sClassName} />;
}

export function RunningTime({ nSince, isBusy, sClassName = "" }: { nSince: number; isBusy: () => boolean; sClassName?: string }) {
  return <Clock sClassName={`font-mono tabular-nums text-accent-text ${sClassName}`} isBusy={isBusy} text={(nNow) => (Math.max(0, nNow - nSince) / 1000).toFixed(1)} />;
}

/** The middle of the screen when there is nothing to solve: a headline, a line and what to do. */
export function Middle({ sTitle, children, big }: { sTitle?: string; big?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex min-h-28 flex-1 flex-col items-center justify-center gap-2 text-center" data-testid="play-middle">
      {big}
      {sTitle && <h2 className="text-[32px] leading-tight font-bold tracking-tight text-balance">{sTitle}</h2>}
      {children}
    </div>
  );
}

