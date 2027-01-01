"use client";
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CrownSolidIcon } from "@/components/Icons";
import { Modal } from "@/components/Modal";
import { S_BIG_BUTTON, S_LINK } from "@/components/tools/play/parts";
import { useWeeklyEvent } from "@/components/tools/weekly/useWeeklyEvent";
import { Attempts, Notice, Ranking } from "@/components/tools/weekly/WeeklyParts";
import { getDataStore, useData } from "@/lib/data/client";
import type { Solve } from "@/lib/db/schema";
import type { WeeklyRun } from "@/lib/friends/timerLink";
import { launchConfetti } from "@/lib/platform/confetti";
import { setTimerRace } from "@/lib/play/timerRace";
import { getEvent } from "@/lib/scramble/events";
import { getServerSettings, getSettings, subscribeSettings } from "@/lib/settings/settings";
import type { TimerPhase } from "@/lib/timer/machine";
import { formatResult, type Penalty } from "@/lib/timer/time";
import { problemText } from "@/lib/weekly/client";
import { timeLeftText, weeklyFormat } from "@/lib/weekly/rules";
import { S_QUIET_BUTTON } from "./parts";
import { StraySheet, TemporaryQuestion } from "./RaceEnd";
import { useRaceSession } from "./useRaceSession";

interface Props {
  run: WeeklyRun;
  /** Where the timer has room for the own solves; null = another tab. */
  elSlot: HTMLElement | null;
  subscribePhase: (listener: (phase: TimerPhase) => void) => () => void;
  onFriends: () => void;
  /** With something to say on the friends' line. */
  onExit: (sSay: string | null) => void;
}

const S_SHEET = "flex max-h-[calc(94dvh-110px)] flex-col gap-3";
const S_WAITS = "Your scramble waits in Tools, Weekly Competition.";

/**
 * An event of the Weekly Competition in the normal timer (user request 2027-01-01), as a race between friends: the own
 * solves in the place of the friends' line, the week's scramble in the place of the own one, a session of choice. A time
 * goes to the ranking with "Send", so +2 and DNF can be set before without a hurry; then the next scramble comes.
 */
export function WeeklyHost({ run, elSlot, subscribePhase, onFriends, onExit }: Props) {
  const router = useRouter();
  const data = useData();
  const bTyping = useSyncExternalStore(subscribeSettings, getSettings, getServerSettings).timerMode === "typing";
  const { nWeek, event } = run.state;
  const weekly = useWeeklyEvent(nWeek, event, run.state);
  const { open, problem, bBusy, openNow, keep, send } = weekly;
  const state = weekly.state ?? run.state;
  const sEvent = getEvent(event).name;
  const { nAttempts, sName } = weeklyFormat(event);
  const [bLeft, setLeft] = useState(false);
  const [bSheet, setSheet] = useState(false);
  const bOver = !state.open && (state.sValue !== null || state.aRanking !== null);
  const bPlays = !bLeft && !bOver;
  const session = useRaceSession(event, run.sSession, bPlays, `Weekly ${sEvent}`);
  const nNext = state.aAttempts.length + 1;

  // The scramble counts once it is seen: it is fetched only when its session is open.
  const bStart = bPlays && session.bReady && !state.open && !bBusy && problem === null;
  const start = useEffectEvent(() => void send({ action: "start", week: nWeek, event, n: nNext }));
  useEffect(() => {
    if (bStart) start();
  }, [bStart]);

  // ---------------------------------------------------------------- own solve
  const pending = open?.pending ?? null;
  const bTurn = bPlays && session.bReady && open !== null && pending === null && !bBusy && problem === null;
  // +2, DNF and deleting work as always until the time is sent. Deleted = DNF: every solve counts.
  const savedIn = open?.saved && data.status === "ready" && data.activeSession?.id === open.saved.sSessionId ? open.saved : null;
  const solve = savedIn && (data.solves.find((s) => s.id === savedIn.sId) ?? data.pending.find((s) => s.id === savedIn.sId && !s.deleted));
  const penaltyNow = savedIn ? (solve?.penalty ?? "dnf") : null;
  const follow = useEffectEvent((penalty: Penalty) => {
    const now = openNow()?.pending;
    if (now && now.penalty !== penalty) keep({ pending: { ...now, penalty } });
  });
  useEffect(() => {
    if (penaltyNow) follow(penaltyNow);
  }, [penaltyNow]);

  const onPhase = useEffectEvent((phase: TimerPhase) => {
    // Left while it runs (reload, closed app): a DNF, as on the event page. Ended without a time: once more.
    if (phase === "running" && bTurn) keep({ bRunning: true });
    else if (phase === "idle" && openNow()?.bRunning) keep({ bRunning: false });
  });
  useEffect(() => subscribePhase((phase) => onPhase(phase)), [subscribePhase]);

  const nOpen = state.open?.n;
  const onSaved = (saved: Solve) => {
    // The attempt it belongs to may have been sent already.
    if (openNow()?.n === nOpen) keep({ saved: { sId: saved.id, sSessionId: saved.sessionId } });
  };
  const submit = async () => {
    if (!pending || !state.open || bBusy) return;
    const next = await send({ action: "result", week: nWeek, event, n: state.open.n, ...pending });
    if (next?.aRanking?.find((row) => row.bMe)?.nPlace === 1) launchConfetti(window.innerWidth / 2, window.innerHeight * 0.4);
  };
  /** A mistyped time that the server refused. */
  const typeAgain = () => {
    const saved = openNow()?.saved;
    weekly.clearProblem();
    keep({ pending: null, saved: null });
    if (saved) void getDataStore().deleteSolves([saved.sId]);
  };

  // ---------------------------------------------------------------- what the timer shows
  const waitText = (): ReactNode => {
    if (!bPlays) return null;
    const sProblem = problem && problemText(problem);
    if (pending) {
      const bRefused = problem === "record" || problem === "impossible";
      return (
        <span className="flex flex-col items-center gap-2">
          {sProblem && (
            <span className="text-[15px] text-fg" role="alert">
              {sProblem}
            </span>
          )}
          <button type="button" className={`${S_BIG_BUTTON} !w-auto min-w-[200px]`} disabled={bBusy} onClick={() => void submit()}>
            {bBusy ? "Sending..." : `Send ${formatResult(pending.nTimeMs, pending.penalty, 2)}`}
          </button>
          {bRefused && bTyping && (
            <button type="button" className={S_LINK} onClick={typeAgain}>
              Type the time again
            </button>
          )}
        </span>
      );
    }
    if (sProblem)
      return (
        <span className="flex flex-col items-center gap-2">
          <span className="text-[15px] text-fg" role="alert">
            {sProblem}
          </span>
          <button type="button" className={`${S_BIG_BUTTON} !w-auto min-w-[200px]`} onClick={weekly.clearProblem}>
            {state.open ? "Continue" : "Try again"}
          </button>
        </span>
      );
    return state.open && session.bReady ? null : "Getting the scramble...";
  };
  useEffect(() => {
    setTimerRace({
      bOn: bPlays,
      bTurn,
      sScramble: bPlays ? (state.open?.aScrambles[0] ?? null) : null,
      wait: waitText(),
      note: pending && nNext < nAttempts ? "The next scramble comes when you send" : null,
      bPenalty: pending !== null,
      bNoInspection: event.endsWith("bf"),
      bNobodyWaits: true,
      onOpen: () => setSheet(true),
      onResult: (nTimeMs, penalty) => keep({ pending: { nTimeMs, penalty }, saved: null, bRunning: false }),
      onSaved,
    });
  });
  useEffect(() => () => setTimerRace(null), []);

  // ---------------------------------------------------------------- the end
  // First the own session comes back; solves in a temporary one are asked about.
  const exit = useEffectEvent(() => onExit(state.open ? S_WAITS : null));
  const bDone = bLeft && session.bAtRest && !session.temp;
  useEffect(() => {
    if (bDone) exit();
  }, [bDone]);
  const leave = () => {
    setSheet(false);
    setLeft(true);
  };
  const bEnd = bOver || (bLeft && session.temp !== null);
  const nMyPlace = state.aRanking?.find((row) => row.bMe)?.nPlace;
  const attempts = <Attempts aAttempts={state.aAttempts} nAttempts={nAttempts} bNext={bPlays} />;
  const fieldText = (i: number): string => state.aAttempts[i] ?? (i !== nNext - 1 ? "" : pending ? formatResult(pending.nTimeMs, pending.penalty, 2) : "now");
  return (
    <>
      {elSlot &&
        bPlays &&
        createPortal(
          <button type="button" className="race-board" data-weekly="" onClick={() => setSheet(true)} data-testid="weekly-board">
            <span className="grid w-9 shrink-0 place-items-center" aria-hidden="true">
              <CrownSolidIcon width="18" height="18" />
            </span>
            <span className="sr-only">Weekly Competition, </span>
            {Array.from({ length: nAttempts }, (_, i) => (
              <span key={i} className="race-field" data-won={i === nNext - 1 || undefined}>
                <b className="block">{i + 1}</b>
                <small className="block h-4 truncate">{fieldText(i)}</small>
              </span>
            ))}
            <span className="sr-only">, open</span>
          </button>,
          elSlot,
        )}
      <Modal bSheet sTitle={`Weekly ${sEvent}`} bOpen={bSheet && bPlays} onClose={() => setSheet(false)}>
        {bSheet && bPlays && (
          <div className={S_SHEET} data-testid="weekly-sheet">
            <p className="-mt-2 text-[15px] text-muted">{`${sName}, ${timeLeftText(nWeek, state.nNow).toLowerCase()}. The ranking shows after your last solve.`}</p>
            {attempts}
            <div className="flex gap-2">
              <button type="button" className={S_QUIET_BUTTON} onClick={leave}>
                Leave
              </button>
              <button
                type="button"
                className={S_QUIET_BUTTON}
                onClick={() => {
                  setSheet(false);
                  onFriends();
                }}
              >
                Friends
              </button>
            </div>
            <p className="text-sm text-muted">You can go on later this week. A scramble you have seen still counts.</p>
          </div>
        )}
      </Modal>
      <Modal bSheet sTitle="Leave the Weekly Competition?" bOpen={session.stray !== null} onClose={() => session.stray && session.backToRace()}>
        {session.stray && <StraySheet sName={session.stray.name} sEvent={sEvent} sWhat="Weekly Competition" onBack={session.backToRace} onLeave={leave} />}
      </Modal>
      {/* On another tab the result waits until the timer is back. */}
      <Modal bSheet sTitle={bOver ? `Weekly ${sEvent}${state.sValue ? `: ${state.sValue}` : ""}` : `Weekly ${sEvent}`} bOpen={bEnd && elSlot !== null} onClose={() => bEnd && elSlot !== null && onExit(null)}>
        {bEnd && (
          <div className={S_SHEET} data-testid="weekly-end">
            {bOver && nMyPlace !== undefined && <p className="-mt-2 text-[17px] font-semibold">{`Place ${nMyPlace} of ${state.aRanking?.length ?? nMyPlace}`}</p>}
            {bOver && problem && <p className="text-[15px] text-muted">{problemText(problem)}</p>}
            {bOver && <Notice state={state} />}
            {attempts}
            {bOver && state.aRanking && (
              <div className="min-h-[104px] overflow-y-auto">
                <Ranking aRows={state.aRanking} bAdmin={false} onRemove={() => undefined} />
              </div>
            )}
            <TemporaryQuestion session={session} sFrom="from this event" onProblem={() => onExit("The solves could not be moved. They are in their own session.")} />
            {bOver && (
              <button
                type="button"
                className={S_BIG_BUTTON}
                onClick={() => {
                  onExit(null);
                  router.push("/tools?tool=weekly");
                }}
              >
                All events
              </button>
            )}
          </div>
        )}
      </Modal>
    </>
  );
}
