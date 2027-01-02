"use client";
import { useMemo, useState } from "react";
import { SolveDetail } from "@/components/times/SolveDetail";
import type { Solve } from "@/lib/db/schema";
import { formatStat, precisionFor } from "@/lib/stats/format";
import { rollingAverage } from "@/lib/stats/rolling";
import { sessionData } from "@/lib/stats/sessionCache";
import { usePrecision } from "@/lib/settings/settings";
import { formatResult } from "@/lib/timer/time";

const N_ROWS = 50;
/** An ao12 needs the 11 solves before it. */
const N_BEFORE = 11;
const S_GRID = "grid grid-cols-[2.5rem_1fr_4.5rem_4.5rem] items-center";

/** Typing mode on wide screens: the last times with the ao5 and ao12 they ended, newest first. A tap opens the solve. */
export function TypingList({ solves }: { solves: readonly Solve[] }) {
  const nDp = precisionFor(solves[0]?.event, usePrecision());
  const [sDetailId, setDetailId] = useState<string | null>(null);
  const aRows = useMemo(() => {
    const aValues = sessionData(solves).stats.values.slice(-(N_ROWS + N_BEFORE));
    const aAo5 = rollingAverage(aValues, 5);
    const aAo12 = rollingAverage(aValues, 12);
    return solves.slice(0, N_ROWS).map((solve, i) => ({ solve, nAo5: aAo5[aValues.length - 1 - i], nAo12: aAo12[aValues.length - 1 - i] }));
  }, [solves]);
  if (solves.length === 0) return null;
  const average = (n: number | null | undefined) => <span className="text-right text-muted">{n === null || n === undefined ? "" : formatStat(n, nDp)}</span>;
  return (
    <aside aria-label="Last times" className="typing-list hide-when-active">
      <div className={`${S_GRID} h-9 shrink-0 text-[13px] text-muted`} aria-hidden="true">
        <span />
        <span>Time</span>
        <span className="text-right">ao5</span>
        <span className="text-right">ao12</span>
      </div>
      <ol className="min-h-0 flex-1 overflow-y-auto">
        {aRows.map(({ solve, nAo5, nAo12 }, i) => (
          <li key={solve.id} className="border-t border-surface">
            <button type="button" className={`${S_GRID} h-9 w-full text-left font-mono text-[15px]`} onClick={() => setDetailId(solve.id)}>
              <span className="text-[13px] text-muted">{solves.length - i}</span>
              <span className="font-bold whitespace-nowrap">{formatResult(solve.timeMs, solve.penalty, nDp)}</span>
              {average(nAo5)}
              {average(nAo12)}
            </button>
          </li>
        ))}
      </ol>
      <SolveDetail solve={solves.find((s) => s.id === sDetailId) ?? null} onClose={() => setDetailId(null)} onDeleted={() => setDetailId(null)} />
    </aside>
  );
}
