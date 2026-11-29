"use client";
import dynamic from "next/dynamic";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { SessionPill } from "@/components/session/SessionPill";
import { formatStat } from "@/components/timer/TimerStats";
import { UndoToast } from "@/components/timer/UndoToast";
import { SolveDetail } from "@/components/times/SolveDetail";
import { getDataStore, useData } from "@/lib/data/client";
import { histogram } from "@/lib/stats/histogram";
import { A_AVERAGES, bldStats, computeStats, phaseMeans } from "@/lib/stats/summary";
import { trend } from "@/lib/stats/trend";
import { usePrecision } from "@/lib/settings/settings";
import { formatAverageMs, type Precision } from "@/lib/timer/time";
import { HistogramChart } from "./HistogramChart";

const TimeGraph = dynamic(() => import("./TimeGraph"), {
  ssr: false,
  loading: () => <p className="h-[290px] text-sm text-muted">Loading graph...</p>,
});

const A_TREND_WINDOWS = [25, 50, 100, 500] as const;

function Card({ sTitle, children, sTestId }: { sTitle: string; children: ReactNode; sTestId?: string }) {
  return (
    <section className="rounded-2xl bg-surface p-4" data-testid={sTestId}>
      <h2 className="mb-3 text-sm font-semibold tracking-wide text-muted uppercase">{sTitle}</h2>
      {children}
    </section>
  );
}

function Pair({ sLabel, sValue, sTestId }: { sLabel: string; sValue: string; sTestId?: string }) {
  return (
    <div className="flex justify-between py-1">
      <span className="text-muted">{sLabel}</span>
      <span className="font-mono tabular-nums" data-testid={sTestId}>
        {sValue}
      </span>
    </div>
  );
}

function percent(nRate: number | null): string {
  return nRate === null ? "-" : `${(nRate * 100).toFixed(1)} %`;
}

function signedMs(nMs: number, nDp: Precision): string {
  return `${nMs > 0 ? "+" : nMs < 0 ? "-" : ""}${formatAverageMs(Math.abs(nMs), nDp)}`;
}

export function StatsScreen() {
  const data = useData();
  const nDp = usePrecision();
  const session = data.activeSession;
  const [nTrendWindow, setTrendWindow] = useState<number>(100);
  const [sDetailId, setDetailId] = useState<string | null>(null);
  const [sUndoId, setUndoId] = useState<string | null>(null);
  const dismissUndo = useCallback(() => setUndoId(null), []);

  // Statistics are computed oldest first; the data store keeps newest first.
  const aOldestFirst = useMemo(() => [...data.solves].reverse(), [data.solves]);
  const stats = useMemo(() => computeStats(aOldestFirst), [aOldestFirst]);
  const dist = useMemo(() => histogram(stats.values), [stats]);
  const trendResult = useMemo(() => trend(stats.values, nTrendWindow), [stats, nTrendWindow]);
  const bBld = session?.event.endsWith("bf") ?? false;
  const bld = useMemo(() => (bBld ? bldStats(aOldestFirst) : null), [bBld, aOldestFirst]);
  const nPhases = session?.type === "multiphase" ? (session.nPhases ?? 2) : 0;
  const aPhaseMeans = useMemo(() => (nPhases > 0 ? phaseMeans(aOldestFirst, nPhases) : []), [nPhases, aOldestFirst]);

  const openIndex = useCallback((nIndex: number) => setDetailId(aOldestFirst[nIndex]?.id ?? null), [aOldestFirst]);
  const detail = sDetailId ? (data.solves.find((s) => s.id === sDetailId) ?? null) : null;

  const nChange =
    trendResult.nRecentMeanMs !== null && trendResult.nPreviousMeanMs !== null
      ? trendResult.nRecentMeanMs - trendResult.nPreviousMeanMs
      : null;

  return (
    <main className="page-pad h-dvh overflow-y-auto">
      <div className="mx-auto flex max-w-3xl flex-col gap-4 p-4 pt-[calc(env(safe-area-inset-top)+12px)]">
        <div className="flex items-center justify-between gap-2">
          <SessionPill />
          <span className="text-sm text-muted">{stats.nCount} solves</span>
        </div>

        {stats.nCount === 0 ? (
          <p className="p-6 text-center text-muted">No solves yet. Statistics appear after your first solve.</p>
        ) : (
          <ErrorBoundary name="Statistics">
            <Card sTitle="Averages" sTestId="stats-averages">
              <table className="w-full font-mono text-sm tabular-nums">
                <thead>
                  <tr className="text-left text-xs text-muted">
                    <th className="py-1 font-normal" />
                    <th className="py-1 text-right font-normal">Current</th>
                    <th className="py-1 text-right font-normal">Best</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="py-1 text-muted">single</td>
                    <td className="py-1 text-right" data-testid="current-single">{formatStat(stats.nCurrentSingle, nDp, true)}</td>
                    <td className="py-1 text-right">
                      {stats.bestSingle ? (
                        <button type="button" className="underline-offset-2 hover:underline" data-testid="best-single" onClick={() => openIndex(stats.bestSingle?.nIndex ?? -1)}>
                          {formatStat(stats.bestSingle.nValue, nDp, true)}
                        </button>
                      ) : (
                        "-"
                      )}
                    </td>
                  </tr>
                  {A_AVERAGES.map(({ key }) => (
                    <tr key={key}>
                      <td className="py-1 text-muted">{key}</td>
                      <td className="py-1 text-right" data-testid={`current-${key}`}>{formatStat(stats.averages[key].nCurrent, nDp)}</td>
                      <td className="py-1 text-right" data-testid={`best-${key}`}>{formatStat(stats.averages[key].best?.nValue, nDp)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>

            <Card sTitle="Session" sTestId="stats-session">
              <Pair sLabel="Mean" sValue={formatStat(stats.nMeanMs, nDp)} sTestId="stats-mean" />
              <Pair sLabel="Standard deviation" sValue={formatStat(stats.nStdDevMs, nDp)} sTestId="stats-sd" />
              <Pair sLabel="Solves" sValue={String(stats.nCount)} />
              <Pair sLabel="DNF" sValue={`${stats.nDnf} (${percent(stats.nDnfRate)})`} sTestId="stats-dnf" />
            </Card>

            {bld && (
              <Card sTitle="Blindfolded" sTestId="stats-bld">
                <Pair sLabel="Success rate" sValue={`${bld.nSuccesses}/${bld.nAttempts} (${percent(bld.nSuccessRate)})`} />
                <Pair sLabel="Mean of successes" sValue={formatStat(bld.nSuccessMeanMs, nDp)} />
                <Pair sLabel="Memo mean" sValue={formatStat(bld.nMemoMeanMs, nDp)} />
                <Pair sLabel="Execution mean" sValue={formatStat(bld.nExecMeanMs, nDp)} />
              </Card>
            )}

            {aPhaseMeans.length > 0 && (
              <Card sTitle="Phases" sTestId="stats-phases">
                {aPhaseMeans.map((nMs, i) => (
                  <Pair key={i} sLabel={`Phase ${i + 1} mean`} sValue={formatStat(nMs, nDp)} />
                ))}
              </Card>
            )}

            <Card sTitle="Trend" sTestId="stats-trend">
              <div className="mb-2 flex flex-wrap gap-2" role="group" aria-label="Trend window">
                {A_TREND_WINDOWS.map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={nTrendWindow === n}
                    className="rounded-md bg-surface-2 px-2 py-1 text-xs aria-pressed:bg-accent aria-pressed:text-white"
                    onClick={() => setTrendWindow(n)}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <Pair sLabel={`Mean of last ${nTrendWindow}`} sValue={formatStat(trendResult.nRecentMeanMs, nDp)} />
              <Pair sLabel={`Mean of the ${nTrendWindow} before`} sValue={formatStat(trendResult.nPreviousMeanMs, nDp)} />
              <Pair sLabel="Change" sValue={nChange === null ? "-" : signedMs(nChange, nDp)} />
              <Pair
                sLabel="Per solve"
                sValue={trendResult.nSlopeMsPerSolve === null ? "-" : `${signedMs(trendResult.nSlopeMsPerSolve, nDp)}`}
              />
            </Card>

            <Card sTitle="Times">
              <ErrorBoundary name="Graph">
                <TimeGraph aSingles={stats.values} aAo5={stats.averages.ao5.series} aAo12={stats.averages.ao12.series} onSelect={openIndex} />
              </ErrorBoundary>
            </Card>

            <Card sTitle="Distribution">
              <HistogramChart histogram={dist} />
            </Card>
          </ErrorBoundary>
        )}

      </div>

      <SolveDetail solve={detail} onClose={() => setDetailId(null)} onDeleted={(sId) => setUndoId(sId)} />
      {sUndoId && (
        <UndoToast
          key={sUndoId}
          sMessage="Solve deleted."
          onUndo={() => {
            void getDataStore().restoreSolves([sUndoId]);
            setUndoId(null);
          }}
          onDismiss={dismissUndo}
        />
      )}
    </main>
  );
}
