"use client";
import type { ReactNode } from "react";
import { resultMs } from "@/lib/play/game";
import type { PersonSolve } from "@/lib/play/protocol";

/* Small pieces of the friends' menu. */

export const S_LABEL = "mt-4 mb-1.5 text-sm text-muted";
export const S_LIST = "border-y border-muted/20 [&>li]:border-t [&>li]:border-muted/20 [&>li:first-child]:border-t-0";
export const S_QUIET_BUTTON = "min-h-[50px] w-full rounded-[13px] bg-surface-2 px-4 text-[17px] font-semibold disabled:text-muted";
/** The button at the end of a row. */
export const S_ROW_BUTTON = "min-h-11 shrink-0 rounded-xl px-4 text-[15px] font-semibold";

/** How many messages are new. */
export function Badge({ n, sWhat = "new" }: { n: number; sWhat?: string }) {
  return (
    <span className="inline-grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1.5 text-xs font-bold text-white">
      {n > 99 ? "99+" : n}
      <span className="sr-only"> {sWhat}</span>
    </span>
  );
}

/** The last times as bars, tall = slow; a PB is yellow, a DNF an outline. */
export function Bars({ log }: { log: readonly PersonSolve[] }) {
  const aShown = log.slice(-10);
  const aFinite = aShown.map(resultMs).filter(Number.isFinite);
  const nLow = Math.min(...aFinite) * 0.985;
  const nSpan = Math.max(...aFinite) - nLow || 1;
  return (
    <svg viewBox="0 0 70 24" width="70" height="24" aria-hidden="true">
      {aShown.map((s, i) => {
        const nMs = resultMs(s);
        const bOk = Number.isFinite(nMs);
        const nHeight = bOk ? 5 + ((nMs - nLow) / nSpan) * 18 : 23;
        const sFill = !bOk ? "fill-none stroke-muted/50" : s.bPb ? "fill-pb-step" : i === aShown.length - 1 ? "fill-fg" : "fill-muted/50";
        return <rect key={s.id} x={(10 - aShown.length + i) * 7 + 0.5} y={24 - nHeight} width="5" height={nHeight} rx="1.2" className={sFill} />;
      })}
    </svg>
  );
}

/** A person in a list: name, a quiet line, and what can be done at the end. */
export function PersonRow({ sName, sText, onOpen, children }: { sName: string; sText: string; onOpen?: (() => void) | undefined; children?: ReactNode }) {
  const who = (
    <>
      <b className="block truncate font-semibold">{sName}</b>
      <small className="block truncate text-sm text-muted">{sText}</small>
    </>
  );
  return (
    <li className="flex items-center gap-2.5">
      {onOpen ? (
        <button type="button" className="min-h-[60px] min-w-0 flex-1 py-2 text-left" onClick={onOpen}>
          {who}
        </button>
      ) : (
        <span className="min-h-[60px] min-w-0 flex-1 py-2">{who}</span>
      )}
      {children}
    </li>
  );
}

/** Choices that go over more than one line (events, kinds of a room). */
export function Chips<T extends string>({ sLabel, aOptions, value, onPick }: { sLabel: string; aOptions: readonly (readonly [T, string])[]; value: T; onPick: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={sLabel}>
      {aOptions.map(([v, sName]) => (
        <button key={v} type="button" aria-pressed={v === value} className={`min-h-11 rounded-xl px-3.5 text-[15px] font-semibold ${v === value ? "bg-fg text-bg" : "bg-surface-2"}`} onClick={() => onPick(v)}>
          {sName}
        </button>
      ))}
    </div>
  );
}
