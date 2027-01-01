"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { ChevronLeftIcon } from "@/components/Icons";
import { PuzzleIcon } from "@/components/PuzzleIcon";
import { RoomSwitch, S_PRIMARY } from "@/components/tools/RoomParts";
import { RoomTimer, type RoomResult, type RoomTimerTexts } from "@/components/tools/RoomTimer";
import { SolveIn, useSolveIn } from "@/components/tools/play/SolveIn";
import { S_FIELD, S_LINK } from "@/components/tools/play/parts";
import { SessionSelect, useSaveToSession } from "@/components/tools/SaveToSession";
import { ScramblePreview } from "@/components/timer/ScramblePreview";
import { launchConfetti } from "@/lib/platform/confetti";
import type { NewSolveInput } from "@/lib/data/dataStore";
import { countFmcMoves } from "@/lib/scramble/fmc";
import { countKindOf, getEvent } from "@/lib/scramble/events";
import { multiPenalty } from "@/lib/stats/multi";
import { formatMs, N_MS_PER_MOVE } from "@/lib/timer/time";
import { getFriendsView, getServerFriendsView, setFriendsView, subscribeFriendsView } from "@/lib/friends/timerLink";
import { isTimerFree, subscribeTimerRace } from "@/lib/play/timerRace";
import { problemText } from "@/lib/weekly/client";
import type { WeeklyRankingRow } from "@/lib/weekly/protocol";
import { timeLeftText, weekDatesText, weekEndMs, weeklyFormat, type WeeklyEventId } from "@/lib/weekly/rules";
import { CubesPicker, FmcAttempt, MultiAttempt } from "./CountAttempts";
import { useWeeklyEvent } from "./useWeeklyEvent";
import { Attempts, Notice, Ranking } from "./WeeklyParts";

const T: RoomTimerTexts = {
  scrambleLoading: "",
  running: "Tap anywhere to stop",
  tapStart: "Hold and release to start",
  waitingFor: () => "",
  sent: "",
  redo: "",
  send: "Send",
  typed: "Enter time",
  typedPh: "9.52, 952 or DNF",
  typedOff: "Back to the timer",
};

type AttemptResult = RoomResult & { nSolved?: number; sSolution?: string };
type SendResult = (result: AttemptResult) => Promise<boolean>;

/** The attempt as a solve of a session, as the timer screen saves it. */
function asSolve(event: WeeklyEventId, aScrambles: readonly string[], result: AttemptResult): NewSolveInput {
  const { nTimeMs, penalty, nSolved = 0, sSolution } = result;
  const scramble = aScrambles.join("\n");
  const kind = countKindOf(event);
  if (kind === "fmc") return { timeMs: penalty === "dnf" ? 0 : countFmcMoves(sSolution ?? "").nMoves * N_MS_PER_MOVE, penalty, scramble, ...(sSolution ? { comment: sSolution.trim() } : {}) };
  if (kind === "multi") {
    const multi = { solved: nSolved, attempted: aScrambles.length };
    return { timeMs: nTimeMs, penalty: penalty === "dnf" ? "dnf" : multiPenalty(multi), scramble, multi };
  }
  return { timeMs: nTimeMs, penalty, scramble };
}

/** One event of a week: own solves on top, the timer below; after the last solve the ranking takes its place. */
export function WeeklyEvent({ nWeek, event, bAdmin, onClose }: { nWeek: number; event: WeeklyEventId; bAdmin: boolean; onClose: () => void }) {
  const { state, open, problem, bBusy, nClockOffset, openNow, keep, send } = useWeeklyEvent(nWeek, event);
  const [sNote, setNote] = useState<string | null>(null);
  const [nCubes, setCubes] = useState(5);
  const { choice: saveChoice, change: changeSaveChoice, sStatus: sSaveStatus, save } = useSaveToSession("weekly");
  /** Before the scramble the switch shows only to people who use it: the normal timer has its own choice of a session. */
  const [bSaves] = useState(saveChoice.bOn);
  const { nAttempts, sName } = weeklyFormat(event);
  const kind = countKindOf(event);
  const router = useRouter();
  const solveIn = useSolveIn(event);
  const run = useSyncExternalStore(subscribeFriendsView, getFriendsView, getServerFriendsView).weekly;
  const bOnTimer = run?.state.nWeek === nWeek && run.state.event === event;
  /** A race or another event has the timer. */
  const bTimerFree = useSyncExternalStore(subscribeTimerRace, isTimerFree, () => true);
  const toTimer = () => {
    if (!state) return;
    setFriendsView({ weekly: { state, sSession: solveIn.sSession } });
    router.push("/");
  };
  const start = (n: number) => send({ action: "start", week: nWeek, event, n, ...(kind === "multi" ? { nCubes } : {}) });

  const load = async () => {
    const next = await send({ action: "event", week: nWeek, event });
    // The page went away while the timer ran: there is no time for this solve.
    if (next?.open && openNow()?.bRunning && !openNow()?.pending) {
      const { n, aScrambles } = next.open;
      if (!(await send({ action: "result", week: nWeek, event, n, nTimeMs: 0, penalty: "dnf" }))) return;
      setNote(`The timer was still running when you left, so solve ${n} is a DNF.`);
      await save(event, asSolve(event, aScrambles, { nTimeMs: 0, penalty: "dnf" }));
    }
  };
  const loadRef = useRef(load);
  useEffect(() => {
    void loadRef.current();
  }, []);

  const submit: SendResult = async (result) => {
    if (!state?.open) return false;
    const { n, aScrambles } = state.open;
    setNote(null);
    // Solved in the normal timer and not sent there: the solve is in its session already.
    const bSaved = openNow()?.saved != null;
    const next = await send({ action: "result", week: nWeek, event, n, ...result });
    if (!next) return false;
    if (!bSaved) await save(event, asSolve(event, aScrambles, result));
    if (next.sValue !== null) {
      if (next.aRanking?.find((row) => row.bMe)?.nPlace === 1) launchConfetti(window.innerWidth / 2, window.innerHeight * 0.4);
    } else if (kind === null) {
      // The next scramble comes by itself; if that fails, "Show scramble" is there.
      await start(n + 1);
    }
    return true;
  };

  const remove = async (row: WeeklyRankingRow) => {
    if (!window.confirm(`Remove ${row.sName}'s ${row.sValue} from the ranking?`)) return;
    try {
      const response = await fetch("/api/admin/weekly", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nWeek, event, sUserId: row.sUserId, action: "remove" }) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      await load();
    } catch (error: unknown) {
      setNote(`Not removed: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const nNow = state?.nNow ?? 0;
  /** FMC and MultiBLD have no stopwatch: they stay here. */
  const bMyTimer = kind === null && bTimerFree;
  const nNext = (state?.aAttempts.length ?? 0) + 1;
  let body: ReactNode = null;
  if (!state)
    body = problem ? (
      <button type="button" className={S_PRIMARY} onClick={() => void load()}>
        Try again
      </button>
    ) : (
      <p className="pt-6 text-center text-muted" role="status">
        Loading...
      </p>
    );
  else if (bOnTimer)
    body = (
      <section className="flex flex-col items-center gap-4 rounded-[26px] bg-surface p-6 text-center shadow-sm">
        <p className="text-lg font-bold">This event is on your timer</p>
        <button type="button" className={`${S_PRIMARY} max-w-[280px]`} onClick={() => router.push("/")}>
          Back to the timer
        </button>
      </section>
    );
  else if (state.aRanking && !state.open) body = <Ranking aRows={state.aRanking} bAdmin={bAdmin} onRemove={(row) => void remove(row)} />;
  else {
    const attempt = state.open;
    const card = (children: ReactNode) => <section className="flex min-h-[380px] flex-1 flex-col rounded-[26px] bg-surface p-3.5 shadow-sm">{children}</section>;
    if (!attempt || !open)
      body = card(
        <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
          <p className="text-lg font-bold">{nAttempts === 1 ? "Your attempt" : `Solve ${nNext} of ${nAttempts}`}</p>
          {kind === "multi" && <CubesPicker nCubes={nCubes} onChange={setCubes} />}
          <p className="max-w-[280px] text-[15px] text-muted">
            {kind === "fmc" ? "Your hour starts as soon as you see the scramble." : kind === "multi" ? "You get one attempt. It counts once you see the scrambles." : "Once you see the scramble, the solve counts."}
          </p>
          {bMyTimer && (
            <div className="flex w-full max-w-[280px] flex-col gap-2 text-left" data-testid="wc-my-timer">
              <label className="text-sm text-muted">
                Session
                <SolveIn event={event} sSession={solveIn.sSession} onPick={solveIn.pick} sClassName={`${S_FIELD} mt-1 text-fg`} />
              </label>
              <button type="button" className={S_PRIMARY} disabled={bBusy} onClick={toTimer}>
                Solve in my timer
              </button>
            </div>
          )}
          <button type="button" className={bMyTimer ? S_LINK : `${S_PRIMARY} max-w-[280px]`} disabled={bBusy} onClick={() => void start(nNext)}>
            {bBusy ? "One moment..." : kind === "multi" ? "Show scrambles" : bMyTimer ? "Show scramble here" : "Show scramble"}
          </button>
        </div>,
      );
    else if (kind === "fmc")
      body = card(
        <FmcAttempt key={attempt.n} sScramble={attempt.aScrambles[0] ?? ""} nStart={attempt.nStartedAt - nClockOffset} sKept={open.sSolution} bBusy={bBusy} onKeep={(sSolution) => keep({ sSolution })} onSend={(sSolution) => void submit({ nTimeMs: 0, penalty: sSolution === null ? "dnf" : "none", sSolution: sSolution ?? "" })} />,
      );
    else if (kind === "multi")
      body = card(
        <MultiAttempt aScrambles={attempt.aScrambles} nClockStart={open.nClockStart} pending={open.pending} bBusy={bBusy} onClock={(nClockStart) => keep({ nClockStart })} onTime={(nTimeMs) => keep({ nClockStart: null, pending: { nTimeMs, penalty: "none" } })} onSend={(result) => void submit(result)} />,
      );
    else {
      const sScramble = attempt.aScrambles[0] ?? "";
      body = card(
        <RoomTimer
          key={attempt.n}
          t={T}
          formatTime={(nMs) => (Number.isFinite(nMs) && nMs >= 0 ? formatMs(nMs, 2) : "DNF")}
          sTestPrefix="wc"
          sScramble={sScramble}
          bCanStart
          bFinal
          bNoInspection={event.endsWith("bf")}
          initialPending={open.pending}
          onPending={(pending) => keep({ pending, bRunning: false })}
          onRunning={() => keep({ bRunning: true })}
          nMyMs={null}
          aWaitingFor={[]}
          nRound={attempt.n}
          onSubmit={(_, result) => submit(result)}
          onActive={() => undefined}
          onOwnResult={() => undefined}
          note={
            <div className="flex h-[112px] w-[176px] items-center justify-center pt-1" data-testid="wc-image">
              <ScramblePreview puzzle={getEvent(event).puzzle} scramble={sScramble} />
            </div>
          }
        />,
      );
    }
  }

  return (
    <>
      <button type="button" className="flex h-9 items-center gap-0.5 self-start text-accent-text" onClick={onClose}>
        <ChevronLeftIcon />
        All events
      </button>
      <div className="flex items-center gap-3 px-1">
        <PuzzleIcon event={event} nSize={36} />
        <div className="min-w-0 flex-1">
          <h2 className="text-2xl leading-tight font-extrabold">{getEvent(event).name}</h2>
          <p className="text-sm text-muted">
            {sName}
            {state && `, ${nNow >= weekEndMs(nWeek) ? weekDatesText(nWeek) : timeLeftText(nWeek, nNow)}`}
          </p>
        </div>
        {state?.sValue && (
          <p className="font-mono text-2xl font-bold" data-testid="wc-value">
            {state.sValue}
          </p>
        )}
      </div>
      <Attempts aAttempts={state?.aAttempts ?? []} nAttempts={nAttempts} bNext={state !== null && state.sValue === null && nNow < weekEndMs(nWeek)} />
      {(problem ?? sNote) && (
        <p className="rounded-2xl bg-holding/15 px-4 py-2.5 text-[15px]" role="alert" data-testid="wc-problem">
          {problem ? problemText(problem) : sNote}
        </p>
      )}
      {state && <Notice state={state} />}
      {body}
      {state && !bOnTimer && (state.open || (!state.aRanking && (!bMyTimer || bSaves))) && (
        <div className="flex items-center gap-2" data-testid="wc-save">
          <RoomSwitch sLabel="Add to my session" bOn={saveChoice.bOn} onChange={(bOn) => changeSaveChoice({ ...saveChoice, bOn })} />
          {saveChoice.bOn && <SessionSelect tool="weekly" sEvent={event} choice={saveChoice} onChoice={changeSaveChoice} sClassName="h-11 min-w-0 flex-1 rounded-full border-r-[10px] border-transparent bg-surface pl-3 text-[15px] font-bold shadow-sm" />}
        </div>
      )}
      {state?.open && bMyTimer && !bOnTimer && (
        <button type="button" className={`${S_LINK} self-center`} disabled={bBusy} onClick={toTimer}>
          Continue in my timer
        </button>
      )}
      {sSaveStatus && (
        <p className="px-1 text-[13px] text-muted" role="status" data-testid="wc-save-status">
          {sSaveStatus}
        </p>
      )}
    </>
  );
}
