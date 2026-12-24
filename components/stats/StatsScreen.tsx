"use client";
import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { Modal } from "@/components/Modal";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { CustomStatsSheet } from "@/components/session/CustomStatsSheet";
import { SessionPill } from "@/components/session/SessionPill";
import { formatDuration, formatStat, precisionFor, totalSolveMs } from "@/lib/stats/format";
import { MultiBlocks } from "./MultiBlocks";
import { UndoToast } from "@/components/timer/UndoToast";
import { SolveDetail } from "@/components/times/SolveDetail";
import { getDataStore, useCompleteData } from "@/lib/data/client";
import { getServerSettings, getSettings, subscribeSettings } from "@/lib/settings/settings";
import { buildRounds, compsimStats, type Round } from "@/lib/stats/compsim";
import { sessionData } from "@/lib/stats/sessionCache";
import { accuracyBuckets, phaseMeans, smoothRates } from "@/lib/stats/summary";
import { bestStat, currentStat, parseStat, sessionStats, statLabel, timerStatCount, toGoText, type StatSpec } from "@/lib/stats/customAverages";
import { formatResult } from "@/lib/timer/time";
import { DNF } from "@/lib/stats/average";
import type { TrendWindow } from "@/lib/stats/charts";
import { DailyBlock } from "./DailyBlock";
import { AccuracyChart } from "./BldBlocks";
import { CompsimBlocks } from "./CompsimBlocks";
import { NotEnough, StatsBlock } from "./StatsBlock";
import { StatsCards, type StatRow } from "./StatsCards";
import { TrendCard } from "./TrendCard";
import { StatsDetail, type AverageRef } from "./StatsDetail";
import { TrendView } from "./TrendView";
import { PageMain } from "@/components/shell/PageMain";

/**
 * Phase colours (user request: the phases must be clearly different): accent blue, orange, green,
 * purple, yellow, pink, teal, red; up to 8 phases. Text colour for the numbered legend dots.
 */
const A_PHASE_COLOURS = [
  { sFill: "#486ddd", sText: "#ffffff" },
  { sFill: "#ff8d49", sText: "#000000" },
  { sFill: "#2bc773", sText: "#000000" },
  { sFill: "#a66cff", sText: "#000000" },
  { sFill: "#ffe411", sText: "#000000" },
  { sFill: "#ff5fa2", sText: "#000000" },
  { sFill: "#2ec4d6", sText: "#000000" },
  { sFill: "#fe5b5b", sText: "#000000" },
] as const;
const phaseColour = (i: number) => A_PHASE_COLOURS[i % A_PHASE_COLOURS.length] as (typeof A_PHASE_COLOURS)[number];

export function StatsScreen() {
  const data = useCompleteData();
  const settings = useSyncExternalStore(subscribeSettings, getSettings, getServerSettings);
  const session = data.activeSession;
  const nDp = precisionFor(session?.event, settings.nTimesDp);
  const bMulti = session?.event === "333mbf";
  const [bCustomStats, setCustomStats] = useState(false);
  const [average, setAverage] = useState<AverageRef | null>(null);
  const [bTrendSheet, setTrendSheet] = useState(false);
  const [sDetailId, setDetailId] = useState<string | null>(null);
  const [sUndoId, setUndoId] = useState<string | null>(null);
  const dismissUndo = useCallback(() => setUndoId(null), []);

  // Statistics are computed oldest first; the data store keeps newest first.
  const { aOldestFirst, stats } = useMemo(() => sessionData(data.solves), [data.solves]);
  const bCompsim = session?.type === "compsim";
  const nTargetMs = session?.settings.nTargetAo5Ms;
  const compsim = useMemo(() => (bCompsim ? compsimStats(buildRounds(data.solves), nTargetMs) : null), [bCompsim, data.solves, nTargetMs]);
  // Comp sim sessions chart their round results (as in CubeTime), the others their singles.
  const aChartValues = compsim ? compsim.aResults : stats.values;
  const aChartTimes = useMemo(() => (compsim ? undefined : aOldestFirst.map((solve) => solve.createdAt)), [compsim, aOldestFirst]);
  // Big time trend (sheet): comp sim opens its finished rounds, the others their solves.
  const aCompleteRounds = useMemo(() => (bCompsim ? buildRounds(data.solves).filter((r) => r.nResultMs !== null).reverse() : []), [bCompsim, data.solves]);
  const formatTrendSingle = useCallback(
    (nIndex: number) => {
      const solve = aOldestFirst[nIndex];
      return bCompsim ? formatStat(aChartValues[nIndex], nDp) : solve ? formatResult(solve.timeMs, solve.penalty, nDp) : "-";
    },
    [bCompsim, aChartValues, aOldestFirst, nDp],
  );
  // Blindfolded (user choice "C"): success ring and accuracy chart (SUCCESS / WO50 come from the custom stats).
  const bBld = !bCompsim && /^\d{3}bf$/.test(session?.event ?? "");
  const bld = useMemo(() => (bBld ? { aAccuracy: ((a) => (a ? smoothRates(a) : null))(accuracyBuckets(aOldestFirst)) } : null), [bBld, aOldestFirst]);
  const nPhases = session?.type === "multiphase" ? (session.nPhases ?? 2) : 0;
  const aPhaseMeans = useMemo(() => (nPhases > 0 ? phaseMeans(aOldestFirst, nPhases) : []), [nPhases, aOldestFirst]);
  const detail = sDetailId ? (data.solves.find((s) => s.id === sDetailId) ?? null) : null;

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

  // Custom stats of the session (lib/stats/customAverages.ts): current values and bests.
  const aCustom = useMemo(() => {
    const aIds = sessionStats(session?.stats, /^\d{3}bf$/.test(session?.event ?? ""));
    return aIds.map((sId) => {
      const spec = parseStat(sId) as StatSpec;
      const current = currentStat(spec, data.solves);
      const best = bestStat(spec, stats.values);
      const bWindow = spec.kind === "ao" || spec.kind === "mo";
      const nSize = spec.kind === "ao" || spec.kind === "mo" || spec.kind === "wo" ? spec.nSize : 0;
      const sCurrent = current.kind === "rate" ? (current.nRate === null ? null : `${(current.nRate * 100).toFixed(2)}%`) : current.nMs === null ? null : formatStat(current.nMs, nDp, spec.kind === "best");
      const open = (nValue: number | null | undefined, nEnd: number | undefined) =>
        bWindow && nValue !== null && nValue !== undefined && nEnd !== undefined
          ? () => setAverage({ sName: statLabel(sId), nValueMs: nValue, nEnd, nSize, bMean: spec.kind === "mo" })
          : undefined;
      const nCurrentMs = current.kind === "time" ? current.nMs : null;
      return {
        sId,
        kind: spec.kind,
        sCurrent,
        // Not while the solves are still being read (they count as none until then).
        sToGo: data.bSolvesComplete ? toGoText(spec, data.solves.length) : null,
        sBest: best ? formatStat(best.nValue, nDp) : null,
        // The current window is the best one (exact values; DNF windows never count).
        bPb: nCurrentMs !== null && nCurrentMs !== DNF && best !== null && best.nValue !== DNF && nCurrentMs <= best.nValue + 1e-6,
        bHasBest: spec.kind === "ao" || spec.kind === "mo" || spec.kind === "wo",
        onOpenCurrent: open(current.kind === "time" ? current.nMs : null, aOldestFirst.length - 1),
        onOpenBest: open(best?.nValue, best?.nIndex),
      };
    });
  }, [session, data.solves, data.bSolvesComplete, stats.values, nDp, aOldestFirst.length]);
  // Trend lines: the session's Ao / Mo stats (user request 2026-12-21); BLD and comp sim chart singles /
  // round results only.
  const aTrendWindows = useMemo<TrendWindow[]>(() => {
    if (bBld || bCompsim) return [];
    return aCustom.flatMap((stat) => {
      const spec = parseStat(stat.sId);
      return spec && (spec.kind === "ao" || spec.kind === "mo") ? [{ sLabel: stat.sId, bMean: spec.kind === "mo", nSize: spec.nSize }] : [];
    });
  }, [bBld, bCompsim, aCustom]);
  const bestSingle = stats.bestSingle ? aOldestFirst[stats.bestSingle.nIndex] : undefined;
  const lastSolve = aOldestFirst[aOldestFirst.length - 1];
  // BEST / CURRENT (user choice "C2"): windows with a best first, mean / success (no best) after them,
  // "best" left out (the Single row shows it).
  const aWindows = aCustom.filter((c) => c.bHasBest);
  const aCurrentRows: StatRow[] = [
    {
      sId: "last",
      sLabel: "LAST",
      sValue: lastSolve ? formatResult(lastSolve.timeMs, lastSolve.penalty, nDp) : null,
      bPb: lastSolve !== undefined && lastSolve === bestSingle,
      onOpen: lastSolve ? () => setDetailId(lastSolve.id) : undefined,
    },
    ...[...aWindows, ...aCustom.filter((c) => !c.bHasBest && c.kind !== "best")].map((c) => ({
      sId: c.sId,
      sLabel: statLabel(c.sId),
      sValue: c.sCurrent,
      sHint: c.sToGo,
      bPb: c.bPb,
      onOpen: c.onOpenCurrent,
    })),
  ];
  const aBestRows: StatRow[] = [
    {
      sId: "single",
      sLabel: "SINGLE",
      sValue: bestSingle ? formatResult(bestSingle.timeMs, bestSingle.penalty, nDp) : null,
      onOpen: bestSingle ? () => setDetailId(bestSingle.id) : undefined,
    },
    ...aWindows.map((c) => ({ sId: c.sId, sLabel: statLabel(c.sId), sValue: c.sBest, onOpen: c.onOpenBest })),
  ];
  const nPhaseTotal = aPhaseMeans.reduce<number>((n, m) => n + (m ?? 0), 0);

  return (
    <PageMain>
      <div className="mx-auto flex max-w-3xl flex-col gap-2.5 px-4 pt-[calc(env(safe-area-inset-top)+12px)] pb-4">
        <div className="flex items-baseline justify-between gap-3 pt-6">
          <h1 className="text-[34px] font-bold">Stats</h1>
          {/* User request 2026-12-24; MultiBLD has its own ATTEMPTS block. Not before every solve is loaded. */}
          {data.bSolvesComplete && !bMulti && (
            <p className="text-[17px] text-muted" data-testid="stats-solve-count">
              <b className="font-bold text-fg tabular-nums">{data.solves.length.toLocaleString("en-US")}</b> {data.solves.length === 1 ? "solve" : "solves"}
            </p>
          )}
        </div>
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <SessionPill />
          </div>
          {/* The session's own averages (also by long press on the timer's stats card); not for comp sim. */}
          {session && session.type !== "compsim" && !bMulti && (
            <button type="button" className="shrink-0 rounded-full bg-surface px-3 py-1.5 text-sm font-medium text-accent-text" onClick={() => setCustomStats(true)}>
              Averages
            </button>
          )}
        </div>
        {session && session.type !== "compsim" && <CustomStatsSheet session={session} nOnTimer={timerStatCount(settings.bShowScrambleImage && session.type !== "timeronly")} bOpen={bCustomStats} onClose={() => setCustomStats(false)} />}

        <ErrorBoundary name="Statistics">
          {bMulti ? (
            <MultiBlocks aSolves={data.solves} onOpenSolve={setDetailId} />
          ) : compsim ? (
            <CompsimBlocks
              stats={compsim}
              bestSingle={bestSingle}
              nTargetMs={nTargetMs}
              nDp={nDp}
              onOpenRound={openRound}
              onOpenSolve={setDetailId}
            />
          ) : (
            <StatsCards aBest={aBestRows} aCurrent={aCurrentRows} />
          )}

          {!bMulti && (
            <TrendCard
              aValues={aChartValues}
              aTimes={aChartTimes}
              aWindows={aTrendWindows}
              nDp={nDp}
              bGlow={settings.bGraphGlow}
              bAnimate={settings.bGraphAnimation}
              onOpen={() => setTrendSheet(true)}
            />
          )}

          {nPhases > 0 && (
            <StatsBlock sTitle="AVERAGE PHASES" sTestId="average-phases">
              {nPhaseTotal > 0 ? (
                <div className="flex flex-col gap-2 py-2">
                  <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full">
                    {aPhaseMeans.map((nMs, i) => (
                      <span key={i} data-phase-segment={i + 1} style={{ width: `${((nMs ?? 0) / nPhaseTotal) * 100}%`, background: phaseColour(i).sFill }} />
                    ))}
                  </div>
                  {aPhaseMeans.map((nMs, i) => (
                    <p key={i} className="flex items-baseline gap-2">
                      <span
                        className="flex h-[18px] w-[18px] items-center justify-center rounded-full text-[11px] font-bold"
                        style={{ background: phaseColour(i).sFill, color: phaseColour(i).sText }}
                      >
                        {i + 1}
                      </span>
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

          <DailyBlock aSessionSolves={data.solves} nDp={nDp} nDayStartHour={settings.nDayStartHour} bCountsOnly={bMulti} />
        </ErrorBoundary>
        {/* Total time spent solving, quietly at the end (user choice "4"); FMC results are move counts, not times. */}
        {data.solves.length > 0 && nDp !== "moves" && (
          <p className="pt-1.5 text-center text-xs text-muted" data-testid="total-solve-time">
            {formatDuration(totalSolveMs(data.solves))} spent solving in this session
          </p>
        )}
      </div>

      <Modal sTitle="Time Trend" sSubtitle={session?.name} bOpen={bTrendSheet} onClose={() => setTrendSheet(false)} bFull>
        {bTrendSheet && (
          <ErrorBoundary name="Time trend" bCompact>
            <TrendView
              aValues={aChartValues}
              aTimes={aChartTimes}
              aWindows={aTrendWindows}
              sNoun={bCompsim ? "Round" : bBld ? "Attempt" : "Solve"}
              nDp={nDp}
              nDayStartHour={settings.nDayStartHour}
              bAnimate={settings.bGraphAnimation}
              formatSingle={formatTrendSingle}
              onOpen={(nIndex) => {
                // Opens on top; closing it returns to the chart.
                const round = aCompleteRounds[nIndex];
                if (round) openRound(round);
                else setDetailId(aOldestFirst[nIndex]?.id ?? null);
              }}
            />
          </ErrorBoundary>
        )}
      </Modal>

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

      <SolveDetail
        solve={detail}
        onClose={() => setDetailId(null)}
        onDeleted={(sId) => {
          // The undo toast is on the page, below the sheet.
          setTrendSheet(false);
          setUndoId(sId);
        }}
        onOpenAverage={(ref) => {
          setDetailId(null);
          setAverage(ref);
        }}
      />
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
    </PageMain>
  );
}
