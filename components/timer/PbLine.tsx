"use client";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { statLabel } from "@/lib/stats/customAverages";
import { formatStat } from "@/lib/stats/format";
import type { NewBest } from "@/lib/stats/newBests";
import type { Precision } from "@/lib/timer/time";

/** Least free space above and below the line. */
const N_GAP_PX = 6;

/** "New PB: ao5 9.017", "New PB: single, ao5 9.017"; three at once without values (one line on a phone). */
function pbText(aBests: readonly NewBest[], nDp: Precision): string {
  const aParts = aBests.map((best) => {
    // The single's value is the time right below.
    if (best.key === "single") return "single";
    const sName = statLabel(best.key).toLowerCase();
    return aBests.length > 2 ? sName : `${sName} ${formatStat(best.nValue, nDp)}`;
  });
  return `New PB: ${aParts.join(", ")}`;
}

/**
 * The line above the time: new bests of the shown solve, else its place ("PB 7!"). On the timer it is placed
 * in the middle between scramble and time (user request 2026-12-23: the same distance to both); neither moves
 * for it. Only a long scramble that leaves no room gives way (`--pb-room`). In typing mode (`bInline`) it is
 * part of the flow, which has equal gaps already. `crown` stands left of it (a time under the WCA PR).
 */
export function PbLine({ aBests, nRank, nDp, sScramble, bInline, crown }: { aBests: readonly NewBest[]; nRank: number | null; nDp: Precision; sScramble: string | null; bInline: boolean; crown?: ReactNode }) {
  const elLine = useRef<HTMLDivElement>(null);
  const bNew = aBests.length > 0;
  const sText = bNew ? pbText(aBests, nDp) : `PB ${nRank}!`;

  useLayoutEffect(() => {
    const el = elLine.current;
    const elStage = el?.closest<HTMLElement>("[data-testid=timer-stage]");
    const elTime = elStage?.querySelector<HTMLElement>("[data-testid=time]");
    const elArea = elStage?.querySelector<HTMLElement>("[data-testid=scramble-area]");
    if (bInline || !el || !elStage || !elTime || !elArea) return;
    /** Free room between the scramble's last line and the digits (both without the empty part of their line box). */
    const room = () => {
      const time = elTime.getBoundingClientRect();
      const nTimeTop = time.top + time.height * 0.14;
      const elScramble = elArea.firstElementChild;
      return { nTimeTop, nScrambleEnd: elScramble ? elScramble.getBoundingClientRect().bottom - 5 : null };
    };
    const place = () => {
      const { nTimeTop, nScrambleEnd } = room();
      const nHeight = el.offsetHeight;
      const nTop = nScrambleEnd === null ? nTimeTop - nHeight - 2 * N_GAP_PX : (nScrambleEnd + nTimeTop - nHeight) / 2;
      el.style.top = `${Math.round(nTop - elStage.getBoundingClientRect().top)}px`;
    };
    const { nTimeTop, nScrambleEnd } = room();
    const nMissing = nScrambleEnd === null ? 0 : el.offsetHeight + 2 * N_GAP_PX - (nTimeTop - nScrambleEnd);
    if (nMissing > 0) elStage.style.setProperty("--pb-room", `${Math.ceil(nMissing)}px`);
    place();
    const observer = new ResizeObserver(place);
    observer.observe(elArea);
    if (elArea.firstElementChild) observer.observe(elArea.firstElementChild);
    return () => {
      observer.disconnect();
      elStage.style.removeProperty("--pb-room");
    };
  }, [bInline, sText, sScramble]);

  return (
    <div ref={elLine} className={`hide-when-active pointer-events-none ${bInline ? "relative" : "absolute inset-x-0 mx-auto w-fit"}`}>
      {crown && <span className="absolute top-1/2 right-full mr-1.5 -translate-y-1/2">{crown}</span>}
      <p data-testid={bNew ? "pb-line" : "pb-rank"} className={`pb-rank relative ${bNew ? "text-[15px]" : "text-xs"}`}>
        {sText}
      </p>
    </div>
  );
}
