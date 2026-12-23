"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { CubeIcon, SpinnerIcon } from "@/components/Icons";
import { ToolHeader } from "@/components/tools/ToolHeader";
import { SmartCubeLine, TrackedScramble } from "@/components/timer/SmartCubeLine";
import { useBtTimer } from "@/lib/platform/btTimer";
import { connectSmartCube, onSmartCubeEvent, setSmartCubeScramble, useSmartCube } from "@/lib/platform/smartCube";
import { useWakeLock } from "@/components/useWakeLock";
import { generateScramble } from "@/lib/scramble/cubing";
import { linearMoves, loadResults, saveResults, summary, type LinearResult } from "@/lib/smartcube/linearFmc";

type Slot = { status: "loading" } | { status: "ready"; sScramble: string } | { status: "error"; sMessage: string };
type Attempt = { phase: "waiting" } | { phase: "solving"; nStart: number; aTurns: readonly string[] } | { phase: "done"; result: LinearResult };

function formatClock(nMs: number): string {
  const nSeconds = Math.floor(nMs / 1000);
  return `${Math.floor(nSeconds / 60)}:${String(nSeconds % 60).padStart(2, "0")}`;
}

/**
 * Linear FMC (user request): scramble a connected smart cube, then solve it straight away; every turn the
 * cube reports counts (lib/smartcube/linearFmc.ts). Results stay on this device.
 */
export function LinearFmcTool({ onClose }: { onClose: () => void }) {
  useWakeLock();
  const cube = useSmartCube();
  const bt = useBtTimer();
  const [slot, setSlot] = useState<Slot>({ status: "loading" });
  const [attempt, setAttempt] = useState<Attempt>({ phase: "waiting" });
  const [aResults, setResults] = useState<LinearResult[]>(() => (typeof window === "undefined" ? [] : loadResults()));
  const [nNow, setNow] = useState(0);
  const nTokenRef = useRef(0);
  const slotRef = useRef(slot);
  useEffect(() => {
    slotRef.current = slot;
  });

  const rescramble = useCallback(() => {
    const nToken = ++nTokenRef.current;
    generateScramble("333fm").then(
      (sScramble) => {
        if (nToken !== nTokenRef.current) return;
        setSlot({ status: "ready", sScramble });
        setAttempt({ phase: "waiting" });
      },
      (error: unknown) => {
        if (nToken === nTokenRef.current) setSlot({ status: "error", sMessage: error instanceof Error ? error.message : String(error) });
      },
    );
  }, []);

  useEffect(() => {
    rescramble();
    const tokenRef = nTokenRef;
    return () => {
      tokenRef.current++;
    };
  }, [rescramble]);

  const bConnected = cube.status === "connected";
  const sScramble = slot.status === "ready" ? slot.sScramble : null;
  useEffect(() => {
    if (bConnected) setSmartCubeScramble(sScramble);
  }, [bConnected, sScramble]);

  const finish = useCallback((nMoves: number | null, nMs: number, aTurns: readonly string[]) => {
    const current = slotRef.current;
    const result: LinearResult = {
      nMoves,
      nMs: Math.max(0, Math.floor(nMs)),
      sScramble: current.status === "ready" ? current.sScramble : "",
      sSolution: linearMoves(aTurns).join(" "),
      nAt: Date.now(),
    };
    setAttempt({ phase: "done", result });
    setResults((aOld) => {
      const aNew = [result, ...aOld];
      saveResults(aNew);
      return aNew;
    });
  }, []);

  const attemptRef = useRef(attempt);
  useEffect(() => {
    attemptRef.current = attempt;
  });
  useEffect(
    () =>
      onSmartCubeEvent((event) => {
        const current = attemptRef.current;
        if (event.type === "start" && current.phase === "waiting") {
          setAttempt({ phase: "solving", nStart: event.t, aTurns: event.aMoves.slice() });
        } else if (event.type === "turn" && current.phase === "solving") {
          setAttempt({ ...current, aTurns: event.aMoves.slice() });
        } else if (event.type === "solved" && current.phase === "solving") {
          finish(linearMoves(event.aMoves).length, event.t - current.nStart, event.aMoves);
        }
      }),
    [finish],
  );

  // The clock while solving (a tool may re-render; the main timer's no-React rule is about the timer tab).
  const bSolving = attempt.phase === "solving";
  useEffect(() => {
    if (!bSolving) return;
    const nTimer = window.setInterval(() => setNow(performance.now()), 250);
    return () => window.clearInterval(nTimer);
  }, [bSolving]);

  const next = () => {
    setSlot({ status: "loading" });
    setAttempt({ phase: "waiting" });
    rescramble();
  };
  const stats = summary(aResults);

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-bg" data-testid="linear-fmc">
      <ToolHeader sName="Linear FMC" icon={<CubeIcon />} onClose={onClose} />
      <div className="mx-auto flex w-full max-w-xl min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+24px)]">
        {!bConnected ? (
          <section className="rounded-2xl bg-surface p-4 text-[15px]" data-testid="linear-connect">
            <p className="font-semibold">Connect a smart cube</p>
            <p className="mt-1 text-muted">
              Scramble the cube, then solve it straight away: every turn counts, nothing can be tried out. GAN and MoYu smart cubes work (also in
              Settings &gt; Bluetooth).
            </p>
            {bt.support === "ok" ? (
              <button
                type="button"
                className="mt-3 rounded-lg bg-surface-2 px-3 py-2 font-semibold text-accent-text disabled:text-muted"
                disabled={cube.status === "connecting"}
                onClick={() => void connectSmartCube()}
              >
                {cube.status === "connecting" ? "Connecting..." : "Connect"}
              </button>
            ) : (
              <p className="mt-2 text-muted">This browser cannot use Bluetooth: Settings &gt; Bluetooth says what to do.</p>
            )}
            {cube.sError && <p className="mt-2 text-warn-12">{cube.sError}</p>}
          </section>
        ) : null}

        <section className="rounded-2xl bg-surface p-4" data-testid="linear-scramble-card">
          {slot.status === "loading" && (
            <span role="status" aria-label="Generating scramble" className="flex justify-center text-accent-text">
              <SpinnerIcon />
            </span>
          )}
          {slot.status === "error" && (
            <button type="button" role="alert" className="text-holding" onClick={next}>
              Scramble failed: {slot.sMessage}. Tap to try again.
            </button>
          )}
          {slot.status === "ready" && (
            <p className="text-center font-mono text-[19px] leading-snug font-semibold break-words" data-testid="linear-scramble">
              {bConnected && cube.view.aTokens.length > 0 && attempt.phase === "waiting" ? <TrackedScramble view={cube.view} /> : slot.sScramble}
            </p>
          )}
          {bConnected && attempt.phase === "waiting" && slot.status === "ready" && cube.view.phase !== "scrambled" && <SmartCubeLine view={cube.view} mode="timed" />}
          {bConnected && attempt.phase === "waiting" && cube.view.phase === "scrambled" && (
            <p className="mt-1 text-center text-sm text-accent-text" data-testid="linear-ready">
              Scrambled. Look as long as you like; from your first turn every turn counts.
            </p>
          )}
        </section>

        {attempt.phase === "solving" && (
          <section className="flex flex-col items-center gap-2 rounded-2xl bg-surface p-4" data-testid="linear-solving">
            <p className="text-6xl font-bold tabular-nums" data-testid="linear-count">
              {linearMoves(attempt.aTurns).length}
            </p>
            <p className="text-sm text-muted">moves &middot; {formatClock(Math.max(0, nNow - attempt.nStart))}</p>
            <p className="font-mono text-sm break-words text-muted" data-testid="linear-moves">
              {linearMoves(attempt.aTurns).join(" ")}
            </p>
            <button
              type="button"
              className="mt-2 rounded-lg bg-surface-2 px-3 py-2 font-semibold text-holding"
              onClick={() => finish(null, performance.now() - attempt.nStart, attempt.aTurns)}
            >
              Give up (DNF)
            </button>
          </section>
        )}

        {attempt.phase === "done" && (
          <section className="flex flex-col items-center gap-2 rounded-2xl bg-surface p-4" data-testid="linear-result">
            <p className="text-4xl font-bold tabular-nums">{attempt.result.nMoves === null ? "DNF" : `${attempt.result.nMoves} moves`}</p>
            <p className="text-sm text-muted">{formatClock(attempt.result.nMs)}</p>
            <p className="font-mono text-sm break-words" data-testid="linear-solution">
              {attempt.result.sSolution || "-"}
            </p>
            <button type="button" className="mt-2 rounded-lg bg-accent px-4 py-2 font-semibold text-white" onClick={next}>
              Next scramble
            </button>
          </section>
        )}

        <section className="rounded-2xl bg-surface p-4 text-[15px]" data-testid="linear-stats">
          <div className="flex justify-between">
            <span>Best</span>
            <span className="font-semibold tabular-nums">{stats.nBest ?? "-"}</span>
          </div>
          <div className="flex justify-between">
            <span>Mean of the last 12</span>
            <span className="font-semibold tabular-nums">{stats.nMean ?? "-"}</span>
          </div>
          <div className="flex justify-between text-muted">
            <span>Attempts</span>
            <span className="tabular-nums">{stats.nCount}</span>
          </div>
          {aResults.length > 0 && (
            <ul className="mt-3 flex flex-col gap-1 text-sm">
              {aResults.slice(0, 12).map((r) => (
                <li key={r.nAt} className="flex justify-between gap-3">
                  <span className="tabular-nums">{r.nMoves === null ? "DNF" : r.nMoves}</span>
                  <span className="min-w-0 truncate font-mono text-muted">{r.sSolution}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
