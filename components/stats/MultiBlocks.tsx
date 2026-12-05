"use client";
import { useMemo } from "react";
import type { Solve } from "@/lib/db/schema";
import { formatMulti, isMultiDnf, multiPoints, multiSummary } from "@/lib/stats/multi";
import { BigValue, StatsBlock } from "./StatsBlock";

const N_RECENT = 10;

/**
 * Stats of a MultiBLD session (user request): results are cubes, points and time, so there are no
 * averages. BEST (gradient, opens the attempt), ATTEMPTS, MEAN POINTS (DNF = 0), ACCURACY (cubes solved of
 * all attempted) and the last ten results.
 */
export function MultiBlocks({ aSolves, onOpenSolve }: { aSolves: readonly Solve[]; onOpenSolve: (sId: string) => void }) {
  const summary = useMemo(() => multiSummary(aSolves), [aSolves]);
  const aRecent = aSolves.filter((s) => s.multi).slice(0, N_RECENT);
  const best = summary.best as Solve | null;
  return (
    <div className="grid grid-cols-2 gap-2.5" data-testid="multi-stats">
      <StatsBlock sTitle="BEST" nHeight={75} bColoured onClick={best ? () => onOpenSolve(best.id) : undefined} sTestId="multi-best-block">
        <BigValue sValue={best ? formatMulti(best) : null} sTestId="multi-best" />
      </StatsBlock>
      <StatsBlock sTitle="ATTEMPTS" nHeight={75}>
        <BigValue sValue={String(summary.nAttempts)} sTestId="multi-attempts" />
      </StatsBlock>
      <StatsBlock sTitle="MEAN POINTS" nHeight={75}>
        <BigValue sValue={summary.nMeanPoints === null ? null : summary.nMeanPoints.toFixed(2)} sTestId="multi-mean-points" />
      </StatsBlock>
      <StatsBlock sTitle="ACCURACY" nHeight={75}>
        <BigValue sValue={summary.nAccuracy === null ? null : `${(summary.nAccuracy * 100).toFixed(1)}%`} sTestId="multi-accuracy" />
      </StatsBlock>
      <div className="col-span-2">
        <StatsBlock sTitle="RECENT RESULTS" sTestId="multi-recent">
          {aRecent.length === 0 ? (
            <p className="py-2 text-sm text-muted">No attempts yet.</p>
          ) : (
            <ul className="mt-1 flex flex-col">
              {aRecent.map((solve) => {
                const multi = solve.multi as NonNullable<Solve["multi"]>;
                const bDnf = isMultiDnf(multi);
                return (
                  <li key={solve.id}>
                    <button type="button" className="flex w-full items-baseline justify-between gap-3 py-1 text-left" onClick={() => onOpenSolve(solve.id)}>
                      <span className={`font-mono text-base font-semibold ${bDnf ? "text-holding" : ""}`}>{formatMulti(solve, true)}</span>
                      <span className="text-[13px] text-muted">
                        {bDnf ? "" : `${multiPoints(multi)} pts \u00b7 `}
                        {new Date(solve.createdAt).toLocaleDateString(undefined, { day: "2-digit", month: "2-digit", year: "2-digit" })}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </StatsBlock>
      </div>
    </div>
  );
}
