"use client";
import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { Modal } from "@/components/Modal";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { SessionPill } from "@/components/session/SessionPill";
import { formatStat } from "@/lib/stats/format";
import { UndoToast } from "@/components/timer/UndoToast";
import { SolveDetail } from "@/components/times/SolveDetail";
import { getDataStore, useData } from "@/lib/data/client";
import { getServerSettings, getSettings, subscribeSettings } from "@/lib/settings/settings";
import { distribution, trend, windowEntries } from "@/lib/stats/charts";
import { buildRounds, compsimStats, type Round } from "@/lib/stats/compsim";
import { accuracyBuckets, computeStats, phaseMeans, rollingWeighted, smoothRates, type AverageKey } from "@/lib/stats/summary";
import { bestOf } from "@/lib/stats/rolling";
import { formatResult } from "@/lib/timer/time";
import { effectiveMs } from "@/lib/stats/average";
import { DistributionChart } from "./DistributionChart";
import { AccuracyChart, SuccessRing } from "./BldBlocks";
import { CompsimBlocks } from "./CompsimBlocks";
import { BigValue, NotEnough, SmallValue, StatsBlock, S_GRADIENT, TimeList } from "./StatsBlock";
import { StatsDetail, type AverageRef } from "./StatsDetail";
import { TrendChart } from "./TrendChart";
import { TrendDetail } from "./TrendDetail";

const M_SIZE: Record<AverageKey, number> = { mo3: 3, ao5: 5, ao12: 12, ao50: 50, ao100: 100, ao1000: 1000 };

function formatWhen(nMs: number): string {
  return new Date(nMs).toLocaleString(undefined, { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export function StatsScreen() {
  const data = useData();
  const settings = useSyncExternalStore(subscribeSettings, getSettings, getServerSettings);
  const nDp = settings.nTimesDp;
  const session = data.activeSession;
  const [average, setAverage] = useState<AverageRef | null>(null);
  const [bTrendSheet, setTrendSheet] = useState(false);
  const [sDetailId, setDetailId] = useState<string | null>(null);
  const [sUndoId, setUndoId] = useState<string | null>(null);
  const dismissUndo = useCallback(() => setUndoId(null), []);

  // Statistics are computed oldest first; the data store keeps newest first.
  const aOldestFirst = useMemo(() => [...data.solves].reverse(), [data.solves]);
  const stats = useMemo(() => computeStats(aOldestFirst), [aOldestFirst]);
  const bCompsim = session?.type === "compsim";
  const nTargetMs = session?.settings.nTargetAo5Ms;
  const compsim = useMemo(() => (bCompsim ? compsimStats(buildRounds(data.solves), nTargetMs) : null), [bCompsim, data.solves, nTargetMs]);
  // Comp sim sessions chart their round results (as in CubeTime), the others their singles.
  const aChartValues = compsim ? compsim.aResults : stats.values;
  const trendData = useMemo(() => trend(aChartValues, settings.nTimeTrendShow), [aChartValues, settings.nTimeTrendShow]);
  // Detailed trend (sheet): every solve (comp sim: every finished round), DNFs included.
  const aCompleteRounds = useMemo(() => (bCompsim ? buildRounds(data.solves).filter((r) => r.nResultMs !== null).reverse() : []), [bCompsim, data.solves]);
  const trendDetail = useMemo(() => {
    if (!bTrendSheet) return null;
    if (bCompsim) {
      return {
        aPoints: aCompleteRounds.map((r) => ({ nValue: r.nResultMs as number, nRawMs: 0 })),
        aLabels: aCompleteRounds.map((r) => ({ sTime: formatStat(r.nResultMs, nDp), sWhen: `Round ${r.nNumber}` })),
      };
    }
    return {
      aPoints: aOldestFirst.map((solve) => ({ nValue: effectiveMs(solve), nRawMs: solve.timeMs })),
      aLabels: aOldestFirst.map((solve) => ({ sTime: formatResult(solve.timeMs, solve.penalty, nDp), sWhen: formatWhen(solve.createdAt) })),
    };
  }, [bTrendSheet, bCompsim, aCompleteRounds, aOldestFirst, nDp]);
  const dist = useMemo(() => distribution(aChartValues), [aChartValues]);
  // Blindfolded (user choice "C"): success, Wo50 and accuracy instead of AO12 / AO100.
  const bBld = !bCompsim && /bf$/.test(session?.event ?? "");
  const bld = useMemo(() => {
    if (!bBld) return null;
    const aWo50 = rollingWeighted(stats.values, 50);
    return {
      nSuccess: aOldestFirst.filter((s) => s.penalty !== "dnf").length,
      nCurrentWo50: aWo50.at(-1) ?? null,
      bestWo50: bestOf(aWo50),
      aAccuracy: ((a) => (a ? smoothRates(a) : null))(accuracyBuckets(aOldestFirst)),
    };
  }, [bBld, stats.values, aOldestFirst]);
  const nPhases = session?.type === "multiphase" ? (session.nPhases ?? 2) : 0;
  const aPhaseMeans = useMemo(() => (nPhases > 0 ? phaseMeans(aOldestFirst, nPhases) : []), [nPhases, aOldestFirst]);
  const detail = sDetailId ? (data.solves.find((s) => s.id === sDetailId) ?? null) : null;

  /** Opens the Stats Detail of an average: its best window or the current one. */
  const openAverage = (key: AverageKey, bBest: boolean) => {
    const avg = stats.averages[key];
    const nEnd = bBest ? avg.best?.nIndex : aOldestFirst.length - 1;
    const nValue = bBest ? avg.best?.nValue : avg.nCurrent;
    if (nEnd === undefined || nValue === undefined || nValue === null) return;
    setAverage({ sName: key.toUpperCase(), nValueMs: nValue, nEnd, nSize: M_SIZE[key], bMean: key === "mo3" });
  };
  const fmt = (n: number | null | undefined) => (n === null || n === undefined ? null : formatStat(n, nDp));
  const openRound = (round: Round) => {
    if (round.nResultMs === null) return;
    setAverage({
      sName: round.format.toUpperCase(),
      nValueMs: round.nResultMs,
      nEnd: 0,
      nSize: round.solves.length,
      bMean: round.format !== "ao5",
      aSolveIds: round.solves.map((s) => s.id),
    });
  };

  const bestAo5 = stats.averages.ao5.best;
  const aBestAo5 = bestAo5 ? windowEntries(stats.values, bestAo5.nIndex, 5, false) : [];
  const bestSingle = stats.bestSingle ? aOldestFirst[stats.bestSingle.nIndex] : undefined;
  const nPhaseTotal = aPhaseMeans.reduce<number>((n, m) => n + (m ?? 0), 0);

  return (
    <main className="page-pad h-dvh overflow-y-auto">
      <div className="mx-auto flex max-w-3xl flex-col gap-2.5 px-4 pt-[calc(env(safe-area-inset-top)+12px)] pb-4">
        <h1 className="pt-6 text-[34px] font-bold">Stats</h1>
        <SessionPill />

        <ErrorBoundary name="Statistics">
          {compsim ? (
            <CompsimBlocks
              stats={compsim}
              bestSingle={bestSingle}
              nTargetMs={nTargetMs}
              nDp={nDp}
              onOpenRound={openRound}
              onOpenSolve={setDetailId}
            />
          ) : (
          <div className="grid grid-cols-2 gap-2.5">
            <StatsBlock sTitle="CURRENT STATS" nHeight={160} bTappable sTestId="current-stats">
              {/* Three rows must fit the 160 px block (title 20, rows 3 x 39, padding 16). */}
              <div className="mt-0.5 flex flex-col gap-0.5">
                <SmallValue sLabel="AO5" sValue={fmt(stats.averages.ao5.nCurrent)} onClick={() => openAverage("ao5", false)} sTestId="current-ao5" />
                {bld ? (
                  <>
                    <SmallValue sLabel="SUCCESS" sValue={stats.nCount === 0 ? null : `${((bld.nSuccess / stats.nCount) * 100).toFixed(2)}%`} sTestId="current-success" />
                    <SmallValue sLabel="WO50" sValue={fmt(bld.nCurrentWo50)} sTestId="current-wo50" />
                  </>
                ) : (
                  <>
                    <SmallValue sLabel="AO12" sValue={fmt(stats.averages.ao12.nCurrent)} onClick={() => openAverage("ao12", false)} sTestId="current-ao12" />
                    <SmallValue sLabel="AO100" sValue={fmt(stats.averages.ao100.nCurrent)} onClick={() => openAverage("ao100", false)} sTestId="current-ao100" />
                  </>
                )}
              </div>
            </StatsBlock>
            {bld ? (
              <StatsBlock sTitle="SOLVES · SUCCESS" nHeight={160} sTestId="success-block">
                <SuccessRing nSuccess={bld.nSuccess} nTotal={stats.nCount} />
                <p className="mt-2 text-[13px] text-muted">
                  MEAN{" "}
                  <span className="font-mono font-bold text-fg" data-testid="stats-mean">
                    {fmt(stats.nMeanMs) ?? "-"}
                  </span>
                </p>
              </StatsBlock>
            ) : (
              <div className="flex flex-col gap-2.5">
                <StatsBlock sTitle="SOLVE COUNT" nHeight={75}>
                  <BigValue sValue={String(stats.nCount)} sTestId="solve-count-stat" />
                </StatsBlock>
                <StatsBlock sTitle="SESSION MEAN" nHeight={75}>
                  <BigValue sValue={fmt(stats.nMeanMs)} sTestId="stats-mean" />
                </StatsBlock>
              </div>
            )}

            <div className="flex flex-col gap-2.5">
              <StatsBlock sTitle="BEST SINGLE" nHeight={75} bColoured onClick={bestSingle ? () => setDetailId(bestSingle.id) : undefined} sTestId="best-single-block">
                <BigValue sValue={bestSingle ? formatResult(bestSingle.timeMs, bestSingle.penalty, nDp) : null} sTestId="best-single" />
              </StatsBlock>
              <StatsBlock sTitle="BEST STATS" nHeight={130} bTappable>
                <div className="mt-1 flex flex-col gap-1">
                  {bld ? (
                    <SmallValue sLabel="WO50" sValue={fmt(bld.bestWo50?.nValue)} sTestId="best-wo50" />
                  ) : (
                    <>
                      <SmallValue sLabel="AO12" sValue={fmt(stats.averages.ao12.best?.nValue)} onClick={() => openAverage("ao12", true)} sTestId="best-ao12" />
                      <SmallValue sLabel="AO100" sValue={fmt(stats.averages.ao100.best?.nValue)} onClick={() => openAverage("ao100", true)} sTestId="best-ao100" />
                    </>
                  )}
                </div>
              </StatsBlock>
            </div>
            <StatsBlock sTitle="BEST AO5" nHeight={215} onClick={bestAo5 ? () => openAverage("ao5", true) : undefined} sTestId="best-ao5-block">
              <BigValue sValue={fmt(bestAo5?.nValue)} bGradientText sTestId="best-ao5" />
              <TimeList
                aEntries={aBestAo5.flatMap((entry) => {
                  const solve = aOldestFirst[entry.nIndex];
                  return solve ? [{ sKey: solve.id, sTime: formatResult(solve.timeMs, solve.penalty, nDp), bTrimmed: entry.bTrimmed }] : [];
                })}
                sTrimmedClass="text-muted"
                sTestId="best-ao5-times"
              />
            </StatsBlock>
          </div>
          )}

          {nPhases > 0 && (
            <StatsBlock sTitle="AVERAGE PHASES" sTestId="average-phases">
              {nPhaseTotal > 0 ? (
                <div className="flex flex-col gap-2 py-2">
                  <div className="flex h-2.5 overflow-hidden rounded-full">
                    {aPhaseMeans.map((nMs, i) => (
                      <span
                        key={i}
                        style={{ width: `${((nMs ?? 0) / nPhaseTotal) * 100}%`, opacity: 1 - (i / Math.max(1, nPhases)) * 0.6 }}
                        className={S_GRADIENT}
                      />
                    ))}
                  </div>
                  {aPhaseMeans.map((nMs, i) => (
                    <p key={i} className="flex items-baseline gap-2">
                      <span className="flex h-[18px] w-[18px] items-center justify-center rounded-full bg-accent text-[11px] font-bold text-white">{i + 1}</span>
                      <span className="font-mono text-base font-medium">{formatStat(nMs, nDp)}</span>
                      <span className="font-mono text-[15px] text-muted">({(((nMs ?? 0) / nPhaseTotal) * 100).toFixed(1)}%)</span>
                    </p>
                  ))}
                </div>
              ) : (
                <NotEnough />
              )}
            </StatsBlock>
          )}

          {bld && (
            <StatsBlock sTitle="ACCURACY" nHeight={bld.aAccuracy ? 150 : 110} sTestId="accuracy">
              {bld.aAccuracy ? (
                <>
                  <AccuracyChart aRates={bld.aAccuracy} />
                  <p className="text-[11px] text-muted">success rate, 20 parts of the session &middot; dashed 50 %</p>
                </>
              ) : (
                <p className="m-auto text-center text-sm text-muted">needs 20 attempts</p>
              )}
            </StatsBlock>
          )}

          <StatsBlock sTitle="TIME TREND" nHeight={trendData ? 310 : 150} onClick={trendData ? () => setTrendSheet(true) : undefined} sTestId="time-trend">
            {trendData ? (
              <div className="mt-3">
                <TrendChart trend={trendData} bGlow={settings.bGraphGlow} bAnimate={settings.bGraphAnimation} />
              </div>
            ) : (
              <NotEnough />
            )}
          </StatsBlock>

          <StatsBlock sTitle="TIME DISTRIBUTION" nHeight={dist ? 300 : 150} sTestId="time-distribution">
            {dist ? (
              <div className="mt-2">
                <DistributionChart distribution={dist} nDp={nDp} bGlow={settings.bGraphGlow} />
              </div>
            ) : (
              <NotEnough />
            )}
          </StatsBlock>
        </ErrorBoundary>
      </div>

      <StatsDetail
        average={average}
        aSolvesOldestFirst={aOldestFirst}
        event={session?.event ?? "333"}
        onClose={() => setAverage(null)}
        onSelectSolve={(sId) => {
          setAverage(null);
          setDetailId(sId);
        }}
      />

      <Modal sTitle="Time Trend" bOpen={bTrendSheet} onClose={() => setTrendSheet(false)}>
        <div className="flex flex-col gap-3" data-testid="time-trend-sheet">
          <div className="rounded-lg bg-surface-2 p-2">
            {trendDetail && (
              <ErrorBoundary name="Time trend" bCompact>
                <TrendDetail
                  aPoints={trendDetail.aPoints}
                  aLabels={trendDetail.aLabels}
                  onOpen={(nIndex) => {
                    setTrendSheet(false);
                    if (bCompsim) {
                      const round = aCompleteRounds[nIndex];
                      if (round) openRound(round);
                    } else {
                      const solve = aOldestFirst[nIndex];
                      if (solve) setDetailId(solve.id);
                    }
                  }}
                />
              </ErrorBoundary>
            )}
          </div>
          <button type="button" className="self-end rounded-lg bg-accent px-4 py-2 font-semibold text-white" onClick={() => setTrendSheet(false)}>
            Done
          </button>
        </div>
      </Modal>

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
