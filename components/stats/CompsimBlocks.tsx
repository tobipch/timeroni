"use client";
import type { Solve } from "@/lib/db/schema";
import { effectiveMs, DNF } from "@/lib/stats/average";
import { windowEntries } from "@/lib/stats/charts";
import type { CompsimStats, Round } from "@/lib/stats/compsim";
import { formatStat } from "@/lib/stats/format";
import { formatMs, formatResult, type Precision } from "@/lib/timer/time";
import { BigValue, StatsBlock } from "./StatsBlock";

interface Props {
  stats: CompsimStats;
  bestSingle: Solve | undefined;
  nTargetMs: number | undefined;
  nDp: Precision;
  onOpenRound: (round: Round) => void;
  onOpenSolve: (sId: string) => void;
}

/** The solves of a round, trimmed ones in parentheses (none trimmed for mo3 / bo3). */
function RoundTimes({ round, nDp, sTestId }: { round: Round; nDp: Precision; sTestId: string }) {
  const aEntries = windowEntries(round.solves.map(effectiveMs), round.solves.length - 1, round.solves.length, round.format !== "ao5");
  return (
    <ul className="mt-2 flex flex-col font-mono text-[17px] leading-snug tabular-nums" data-testid={sTestId}>
      {aEntries.map((entry) => {
        const solve = round.solves[entry.nIndex];
        if (!solve) return null;
        const sTime = formatResult(solve.timeMs, solve.penalty, nDp);
        return (
          <li key={solve.id} className={entry.bTrimmed ? "opacity-60" : undefined}>
            {entry.bTrimmed ? `(${sTime})` : sTime}
          </li>
        );
      })}
    </ul>
  );
}

/** CubeTime's comp sim stats blocks (before the shared trend and distribution blocks). */
export function CompsimBlocks({ stats, bestSingle, nTargetMs, nDp, onOpenRound, onOpenSolve }: Props) {
  const fmt = (n: number | null | undefined) => (n === null || n === undefined ? null : formatStat(n, nDp));
  const { current, best } = stats;
  const nReachedShare = stats.nCount > 0 && stats.nReached !== null ? stats.nReached / stats.nCount : null;
  return (
    <>
      <div className="grid grid-cols-2 gap-2.5">
        <div className="flex flex-col gap-2.5">
          <StatsBlock sTitle="CURRENT" nHeight={300} onClick={current && current.nResultMs !== DNF ? () => onOpenRound(current) : undefined} sTestId="compsim-current-block">
            <BigValue sValue={fmt(current?.nResultMs)} sTestId="compsim-current" />
            {current && <RoundTimes round={current} nDp={nDp} sTestId="compsim-current-times" />}
          </StatsBlock>
          <StatsBlock sTitle="AVERAGES" nHeight={75}>
            <BigValue sValue={String(stats.nCount)} sTestId="compsim-count" />
          </StatsBlock>
        </div>
        <div className="flex flex-col gap-2.5">
          <StatsBlock sTitle="BEST SINGLE" nHeight={75} onClick={bestSingle ? () => onOpenSolve(bestSingle.id) : undefined}>
            <BigValue sValue={bestSingle ? formatResult(bestSingle.timeMs, bestSingle.penalty, nDp) : null} bGradientText sTestId="best-single" />
          </StatsBlock>
          <StatsBlock sTitle="BEST" nHeight={300} bColoured onClick={best && best.nResultMs !== DNF ? () => onOpenRound(best) : undefined} sTestId="compsim-best-block">
            <BigValue sValue={fmt(best?.nResultMs)} sTestId="compsim-best" />
            {best && <RoundTimes round={best} nDp={nDp} sTestId="compsim-best-times" />}
          </StatsBlock>
        </div>
        <StatsBlock sTitle="TARGET" nHeight={75}>
          <BigValue sValue={nTargetMs === undefined ? null : formatMs(nTargetMs, 2)} sTestId="compsim-target" />
        </StatsBlock>
        <StatsBlock sTitle="REACHED" nHeight={75}>
          <BigValue sValue={stats.nCount === 0 || stats.nReached === null ? null : `${stats.nReached}/${stats.nCount}`} sTestId="compsim-reached" />
        </StatsBlock>
      </div>
      <StatsBlock sTitle="REACHED TARGETS" nHeight={50}>
        <div className={`mt-2 h-1.5 overflow-hidden rounded-full ${nReachedShare === null ? "bg-indent-1" : "bg-holding"}`} data-testid="compsim-reached-bar">
          {nReachedShare !== null && <div className="h-full rounded-full bg-ready" style={{ width: `${nReachedShare * 100}%` }} />}
        </div>
      </StatsBlock>
      <div className="grid grid-cols-2 gap-2.5">
        <StatsBlock sTitle="CURRENT MO10 AO5" nHeight={75}>
          <BigValue sValue={fmt(stats.nCurrentMo10)} sTestId="compsim-current-mo10" />
        </StatsBlock>
        <StatsBlock sTitle="BEST MO10 AO5" nHeight={75}>
          <BigValue sValue={fmt(stats.nBestMo10)} sTestId="compsim-best-mo10" />
        </StatsBlock>
      </div>
    </>
  );
}
