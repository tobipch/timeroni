"use client";
import type { ReactNode } from "react";
import { fitFontSize } from "@/components/fitText";

export const S_GRADIENT = "bg-linear-to-br from-gradient-from to-gradient-to";
export const S_GRADIENT_TEXT = `${S_GRADIENT} bg-clip-text text-transparent`;

interface BlockProps {
  sTitle: string;
  /** Height in px as in CubeTime (75 small, 160 / 215 large); omitted = content height. */
  nHeight?: number;
  /** Gradient background (BEST SINGLE). */
  bColoured?: boolean;
  /** Contains tappable rows (overlay0 like a tappable block). */
  bTappable?: boolean;
  onClick?: () => void;
  sTestId?: string;
  children: ReactNode;
}

/**
 * CubeTime's stats block: radius 12, title 13 medium (grey, white on the gradient); tappable blocks
 * use overlay0, the others overlay1.
 */
export function StatsBlock({ sTitle, nHeight, bColoured = false, bTappable = false, onClick, sTestId, children }: BlockProps) {
  const sBackground = bColoured ? `${S_GRADIENT} text-white` : onClick || bTappable ? "bg-surface" : "bg-surface-2";
  // A size container: long values (minutes, over an hour) shrink to its width (fitFontSize).
  const sClass = `@container flex w-full flex-col overflow-hidden rounded-xl px-3 pt-2 pb-2 text-left ${sBackground}`;
  const content = (
    <>
      <h2 className={`text-[13px] font-medium ${bColoured ? "text-white" : "text-muted"}`}>{sTitle}</h2>
      {children}
    </>
  );
  const style = nHeight === undefined ? undefined : { height: `${nHeight}px` };
  return onClick ? (
    <button type="button" className={`${sClass} press-give`} style={style} onClick={onClick} data-testid={sTestId}>
      {content}
    </button>
  ) : (
    <section className={sClass} style={style} data-testid={sTestId}>
      {content}
    </section>
  );
}

/** Big value (largeTitle bold, Recursive); "-" in grey when there is none. */
export function BigValue({ sValue, bGradientText = false, sTestId }: { sValue: string | null; bGradientText?: boolean; sTestId?: string }) {
  if (sValue === null) {
    return (
      <span className="mt-1 text-[28px] font-medium text-muted" data-testid={sTestId}>
        -
      </span>
    );
  }
  return (
    <span
      className={`mt-1 font-mono leading-tight font-bold whitespace-nowrap tabular-nums ${bGradientText ? S_GRADIENT_TEXT : ""}`}
      style={{ fontSize: fitFontSize(sValue, 34) }}
      data-testid={sTestId}
    >
      {sValue}
    </span>
  );
}

/** Small labelled row (CURRENT STATS / BEST STATS); tappable when it has a value and a handler. */
export function SmallValue({ sLabel, sValue, onClick, sTestId }: { sLabel: string; sValue: string | null; onClick?: () => void; sTestId?: string }) {
  const value =
    sValue === null ? (
      <span className="text-[20px] leading-[24px] font-medium text-muted" data-testid={sTestId}>
        -
      </span>
    ) : (
      <span className="font-mono leading-[24px] font-bold whitespace-nowrap tabular-nums" style={{ fontSize: fitFontSize(sValue, 22) }} data-testid={sTestId}>
        {sValue}
      </span>
    );
  const label = <span className="text-[13px] leading-[15px] font-medium text-muted">{sLabel}</span>;
  if (onClick && sValue !== null) {
    return (
      <button type="button" className="flex flex-col items-start text-left" onClick={onClick}>
        {label}
        {value}
      </button>
    );
  }
  return (
    <div className="flex flex-col">
      {label}
      {value}
    </div>
  );
}

/** The times of an average (BEST AO5, comp sim rounds); trimmed ones in parentheses, all fitted to the block. */
export function TimeList({ aEntries, sTrimmedClass, sTestId }: { aEntries: { sKey: string; sTime: string; bTrimmed: boolean }[]; sTrimmedClass: string; sTestId: string }) {
  const aTexts = aEntries.map((e) => (e.bTrimmed ? `(${e.sTime})` : e.sTime));
  const sLongest = aTexts.reduce((sMax, s) => (s.length > sMax.length ? s : sMax), "");
  return (
    <ul className="mt-2 flex flex-col font-mono leading-snug whitespace-nowrap tabular-nums" style={{ fontSize: fitFontSize(sLongest, 17) }} data-testid={sTestId}>
      {aEntries.map((entry, i) => (
        <li key={entry.sKey} className={entry.bTrimmed ? sTrimmedClass : undefined}>
          {aTexts[i]}
        </li>
      ))}
    </ul>
  );
}

/** Text shown by the charts with too little data (CubeTime's wording). */
export function NotEnough() {
  return <p className="m-auto py-6 text-center text-sm whitespace-pre-line text-muted">{"not enough solves to\ndisplay graph"}</p>;
}
