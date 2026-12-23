"use client";
import { effectiveMs } from "@/lib/stats/average";
import { windowEntries } from "@/lib/stats/charts";
import type { Round } from "@/lib/stats/compsim";
import { roundSize } from "@/lib/stats/compsim";
import { formatStat, solveText } from "@/lib/stats/format";
import { fitFontSize } from "@/components/fitText";
import type { Precision } from "@/lib/timer/time";

const M_FORMAT_NAME = { ao5: "Ao5", mo3: "Mo3", bo3: "Best" } as const;

/**
 * Comp sim on the timer (Tobi 2026-12-18): which attempt of the round comes next, prominent below the time,
 * with one slot per attempt (done: its time, next: accent frame, later: empty). After the last attempt the
 * slots keep the finished round (trimmed times in parentheses) and its result, until the next solve starts
 * a new round. The bars of the last attempts are left out in comp sim: the slots show the round.
 */
export function RoundProgress({ round, sEvent, nDp }: { round: Round | null; sEvent: string; nDp: Precision }) {
  const bRunning = round !== null && round.bCurrent && round.nResultMs === null;
  const bFinished = round !== null && round.bCurrent && round.nResultMs !== null;
  const aShown = bRunning || bFinished ? round.solves : [];
  const nSize = bRunning || bFinished ? round.nSize : roundSize(sEvent);
  const aTrimmed = bFinished ? windowEntries(aShown.map(effectiveMs), aShown.length - 1, aShown.length, round.format !== "ao5").map((e) => e.bTrimmed) : [];
  return (
    <div className="round-progress hide-when-active flex w-full max-w-sm flex-col items-center gap-2" data-testid="round-progress">
      <p className="text-xl font-semibold" data-testid="round-info">
        {bFinished ? (
          <>
            <span className="text-muted">Round {round.nNumber} </span>
            <span className="text-accent-text">
              {M_FORMAT_NAME[round.format]} {formatStat(round.nResultMs, nDp)}
            </span>
          </>
        ) : (
          <>
            Solve <span className="text-accent-text">{aShown.length + 1}</span>
            <span className="text-muted"> of {nSize}</span>
          </>
        )}
      </p>
      <ol className="flex w-full gap-1.5" aria-label="Attempts of the round">
        {Array.from({ length: nSize }, (_, i) => {
          const solve = aShown[i];
          const bNext = !bFinished && i === aShown.length;
          const sTime = solve ? solveText(solve, nDp) : "";
          const sSlot = solve ? (aTrimmed[i] ? `(${sTime})` : sTime) : "";
          return (
            <li
              key={i}
              aria-current={bNext ? "step" : undefined}
              className={`@container flex h-8 min-w-0 flex-1 items-center justify-center rounded-md font-mono tabular-nums ${
                solve ? (aTrimmed[i] ? "bg-surface text-muted" : "bg-surface") : bNext ? "outline-2 -outline-offset-2 outline-accent" : "bg-surface/40"
              }`}
            >
              {/* Shrinks to fit a narrow slot (320 px phones, trimmed times in parentheses) instead of "10.4...". */}
              <span className="truncate" style={{ fontSize: fitFontSize(`${sSlot.padStart(6)} `, 14) }}>
                {sSlot}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
