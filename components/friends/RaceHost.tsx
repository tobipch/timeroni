"use client";
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Modal } from "@/components/Modal";
import { useOwnBase } from "@/components/tools/play/GameOptions";
import { countdown, othersWait, outcomeTitle, ownDeviation, resultTitle, type Invited } from "@/components/tools/play/GameView";
import { Clock } from "@/components/tools/play/parts";
import { usePlayRoom } from "@/components/tools/play/usePlayRoom";
import { roundKey } from "@/components/tools/play/usePlaySolves";
import { useScrambleForRoom } from "@/components/tools/useScrambleForRoom";
import { useData } from "@/lib/data/client";
import { newPlayId, type PlayIdentity, type PlayState } from "@/lib/play/client";
import { isIn, isLobby, missing, standing, type Base } from "@/lib/play/game";
import type { PgGame } from "@/lib/play/protocol";
import { raceResult, saveRace } from "@/lib/play/raceLog";
import { eventName, listNames, playProblem } from "@/lib/play/texts";
import { setTimerRace } from "@/lib/play/timerRace";
import type { RoomProblem } from "@/lib/rooms/client";
import { usePrecision } from "@/lib/settings/settings";
import type { TimerPhase } from "@/lib/timer/machine";
import type { Penalty } from "@/lib/timer/time";
import { RaceBoard } from "./RaceBoard";
import { EndSheet, NumberSheet, PeopleSheet, StraySheet } from "./RaceEnd";
import { useRaceSession } from "./useRaceSession";

/** Before the first scramble: time to put down what one was doing. */
const N_COUNTDOWN_MS = 5000;
/** Nobody can come any more: an answer may still be on its way. */
const N_NOBODY_MS = 3000;
/** The room is gone while the own attempt runs: looked at again so soon. */
const N_GONE_MS = 500;

interface Props {
  identity: PlayIdentity;
  initial: PlayState;
  /** Who was asked (only on the device that asked). */
  aInvited: readonly Invited[];
  /** A session's id or S_TEMPORARY. */
  sSession: string;
  /** Where the timer has room for the scoreboard; null = another tab. */
  elSlot: HTMLElement | null;
  isBusy: () => boolean;
  /** The own attempt starts and ends: nothing changes on the screen meanwhile. */
  subscribePhase: (listener: (phase: TimerPhase) => void) => () => void;
  onFriends: () => void;
  onWon: (game: PgGame, sCode: string) => void;
  /** With something to say on the friends' line. */
  onExit: (sSay: string | null) => void;
}

interface OwnSolve {
  id: string;
  sRound: string;
  nTimeMs: number;
  penalty: Penalty;
  /** The solve in the session, once it is there. */
  saved: { sId: string; sSessionId: string } | null;
}

/** "Race starts in 5 s" */
function StartsIn({ isBusy }: { isBusy: () => boolean }) {
  const [nAt] = useState(() => Date.now() + N_COUNTDOWN_MS);
  return <Clock isBusy={isBusy} nEveryMs={250} text={countdown("Race starts", nAt)} />;
}

/**
 * A race between friends in the normal timer (user request 2027-01-01): the scoreboard in the place of the friends'
 * line, the race's scramble in the place of the own one. Until everybody has answered the own solves go on. It lives in the shell, so it goes
 * on while another tab is open.
 */
export function RaceHost({ identity, initial, aInvited, sSession, elSlot, isBusy, subscribePhase, onFriends, onWon, onExit }: Props) {
  // A solve that runs is finished (and saved) first.
  const gone = (problem: RoomProblem): void => {
    if (isBusy()) window.setTimeout(() => gone(problem), N_GONE_MS);
    else onExit(playProblem(problem, "The race"));
  };
  const room = usePlayRoom(identity, initial, gone);
  const { state, send, sendOnce, setPaused } = room;
  const { game, members, nClockMs } = state;
  const sMe = identity.pid;
  const nDp = usePrecision();
  const data = useData();
  const [bLeft, setLeft] = useState(false);
  const bPlays = !bLeft && game !== null && (game.st === "solve" || game.st === "result") && isIn(game, sMe);
  const event = (game ?? initial.game)?.event ?? "333";
  const session = useRaceSession(event, sSession, bPlays);
  const nId = game?.nId ?? 0;
  const sRound = game ? roundKey(game) : "";

  // The finished race stays on the screen while the room asks for another one.
  const [over, setOver] = useState<PgGame | null>(null);
  if (game?.st === "end" && over !== game) setOver(game);
  if (bPlays && over) setOver(null);
  const [bPeople, setPeople] = useState(false);
  if (bPeople && (over || bLeft)) setPeople(false);

  // ---------------------------------------------------------------- the way in
  const ownBase = useOwnBase(event, game?.fair ?? "real");
  const bAsked = !bLeft && game !== null && isLobby(game) && !game.players.some((p) => p.pid === sMe) && !game.aNo.includes(sMe);
  const bTyped = game?.fair !== "real" && (ownBase.base === null || ownBase.base?.src === "typed");
  const join = (base: Base | null = ownBase.base ?? null) => send({ action: "answer", nId, bYes: true, base: game?.fair === "real" ? null : base });
  const joinNow = useEffectEvent(join);
  const bJoinNow = bAsked && ownBase.bReady && !bTyped;
  useEffect(() => {
    if (bJoinNow) joinNow();
  }, [bJoinNow, nId]);

  // Everyone who was asked is here or said no: nobody has to press Start.
  const nPlayers = game?.players.length ?? 0;
  const aComing = aInvited.filter((i) => i.answer !== "no");
  const bLobby = !bLeft && game !== null && isLobby(game) && game.by === sMe;
  const bAll = bLobby && nPlayers >= 2 && nPlayers - 1 >= aComing.length;
  useEffect(() => {
    if (bAll) send({ action: "start", nId });
  }, [bAll, nId, send]);
  const bNobody = bLobby && nPlayers === 1 && aComing.length === 0 && game.players[0]?.pid === sMe;

  // ---------------------------------------------------------------- scrambles
  const usedRef = useRef(new Set<string>());
  const sScramble = game?.cur.scramble ?? null;
  useEffect(() => {
    if (sScramble) usedRef.current.add(sScramble);
  }, [sScramble]);
  const nextScramble = useScrambleForRoom({
    bNeeded: bPlays && game.st === "solve" && sScramble === null,
    bFirst: game?.players.find((p) => !p.nOut && !p.bLeft)?.pid === sMe,
    event,
    sFor: sRound,
    bPrepare: bPlays,
    isUsed: (s) => usedRef.current.has(s),
    send: (scramble) => (game ? sendOnce({ action: "scramble", nId, nRound: game.nRound, scramble }) : Promise.resolve(false)),
  });
  /** The race whose start was counted down. */
  const [nStarted, setStarted] = useState(0);
  const bCounting = bPlays && game.nRound === 1 && nStarted !== nId;
  useEffect(() => {
    if (!bCounting) return;
    const nTimeout = window.setTimeout(() => setStarted(nId), N_COUNTDOWN_MS);
    return () => window.clearTimeout(nTimeout);
  }, [bCounting, nId]);

  // ---------------------------------------------------------------- own solves
  const [own, setOwn] = useState<OwnSolve | null>(null);
  const newest = own?.sRound === sRound ? own : null;
  // +2, DNF and deleting work as always, wherever they are done; the race follows. Deleted = DNF.
  const savedIn = own?.saved && data.status === "ready" && data.activeSession?.id === own.saved.sSessionId ? own.saved : null;
  const solve = savedIn && (data.solves.find((s) => s.id === savedIn.sId) ?? data.pending.find((s) => s.id === savedIn.sId && !s.deleted));
  const penaltyNow = savedIn ? (solve?.penalty ?? "dnf") : null;
  const ownResult = newest ? { ms: newest.nTimeMs, pen: penaltyNow ?? newest.penalty } : undefined;
  const mine = game?.cur.res[sMe] ?? ownResult;
  const bTurn = bPlays && game.st === "solve" && !mine && sScramble !== null && !bCounting && session.bReady;

  /** What the room knows of it. */
  const toldPenaltyRef = useRef<Penalty>("none");
  const onResult = (nTimeMs: number, penalty: Penalty) => {
    if (!game || !sScramble) return;
    const id = newPlayId();
    setOwn({ id, sRound, nTimeMs, penalty, saved: null });
    toldPenaltyRef.current = penalty;
    // The friends hear of a PB as of any other solve of the timer.
    send({ action: "solve", id, event: game.event, scramble: sScramble, ms: nTimeMs, pen: penalty, pbs: [], game: { nId, nRound: game.nRound, next: nextScramble()?.scramble } });
  };
  const follow = useEffectEvent((penalty: Penalty) => {
    if (!own || toldPenaltyRef.current === penalty) return;
    toldPenaltyRef.current = penalty;
    send({ action: "penalty", id: own.id, pen: penalty, pbs: [] });
  });
  useEffect(() => {
    if (penaltyNow) follow(penaltyNow);
  }, [penaltyNow]);

  /** The others see the own attempt counting; only what is solved for the race. */
  const liveRef = useRef(false);
  const onPhase = useEffectEvent((phase: TimerPhase) => {
    setPaused(isBusy());
    if (phase === "running" && bTurn) {
      liveRef.current = true;
      void sendOnce({ action: "live", bOn: true });
    } else if (phase !== "running" && liveRef.current) {
      liveRef.current = false;
      // Ended without a time; a time says it itself.
      if (phase === "idle") void sendOnce({ action: "live", bOn: false });
    }
  });
  useEffect(() => subscribePhase((phase) => onPhase(phase)), [subscribePhase]);

  // ---------------------------------------------------------------- the end
  const toldRef = useRef(0);
  const tellOwnWin = (decided: PgGame) => {
    if (toldRef.current === decided.nId || standing(decided).winner !== sMe) return;
    toldRef.current = decided.nId;
    onWon(decided, state.code);
  };
  const tellWin = useEffectEvent(tellOwnWin);
  useEffect(() => {
    if (over) tellWin(over);
  }, [over]);

  // Kept from the first round on: a race that is left or interrupted can be looked at, too.
  const sCode = state.code;
  useEffect(() => {
    const race = game && raceResult(game, sCode, sMe, Date.now());
    if (race) saveRace(race);
  }, [game, sCode, sMe]);

  /** Said on the friends' line once the race is off the screen. */
  const byeRef = useRef<string | null>(null);
  const quit = (sWhy: string | null = null) => {
    if (bLeft) return;
    byeRef.current = sWhy;
    // Gone before the last penalties were in: it counts as it stands.
    if (game && game.st !== "join") tellOwnWin(game);
    setLeft(true);
    void room.leave();
  };
  const nobody = useEffectEvent(() => quit("Nobody can race right now."));
  useEffect(() => {
    if (!bNobody) return;
    const nTimeout = window.setTimeout(() => nobody(), N_NOBODY_MS);
    return () => window.clearTimeout(nTimeout);
  }, [bNobody]);
  const exit = useEffectEvent(() => onExit(byeRef.current));
  // First the own session comes back; solves in a temporary one are asked about.
  const bDone = bLeft && session.bAtRest && !session.temp && !over;
  useEffect(() => {
    if (bDone) exit();
  }, [bDone]);
  // The race goes on without this person (away for too long, or too late for it), or is off.
  const bOut = !bLeft && !over && (game === null || (!isIn(game, sMe) && (game.st === "solve" || game.st === "result")));
  const out = useEffectEvent(() => quit(game ? "The race goes on without you." : "The race is over."));
  useEffect(() => {
    if (!bOut) return;
    const nTimeout = window.setTimeout(() => out(), 0);
    return () => window.clearTimeout(nTimeout);
  }, [bOut]);

  // ---------------------------------------------------------------- what the timer shows
  const now = game && standing(game);
  const bDecided = game?.st === "result" && now?.bOver === true;
  const nUntil = (game?.nUntil ?? 0) + nClockMs;
  const sProblem = room.problem === "offline" ? "No connection. Retrying..." : room.problem === "rate" ? "Too many requests. Wait a moment." : room.problem ? "Something went wrong. Retrying..." : null;
  const waitText = (): ReactNode => {
    if (!game || !bPlays) return null;
    if (bCounting) return <StartsIn key={nId} isBusy={isBusy} />;
    if (game.st === "result") return <Clock key={`${sRound}${bDecided}`} isBusy={isBusy} nEveryMs={250} text={countdown(bDecided ? "Final" : `Round ${game.nRound + 1}`, nUntil)} />;
    if (mine) return "Next scramble when everyone is done";
    return sScramble && session.bReady ? null : "Generating scramble...";
  };
  const noteText = (): ReactNode => {
    if (!game || !now || !bPlays || bCounting) return null;
    if (game.st === "result") {
      const sMine = ownDeviation(game, now.players.find((p) => p.pid === sMe), mine);
      return (
        <>
          <b className="block text-fg">{bDecided ? outcomeTitle(now, sMe) : resultTitle(game, now, sMe)}</b>
          {sMine && `You were ${sMine}`}
        </>
      );
    }
    if (mine) {
      const aNames = missing(game).filter((p) => p.pid !== sMe && !game.aDone.includes(p.pid)).map((p) => p.name);
      return aNames.length > 0 ? `Waiting for ${listNames(aNames)}` : null;
    }
    const wait = othersWait(game, sMe, nClockMs);
    return wait && <Clock isBusy={isBusy} nEveryMs={500} text={wait} />;
  };
  useEffect(() => {
    const sNote = noteText();
    setTimerRace({
      bOn: bPlays,
      bTurn,
      sScramble: bPlays && !bCounting ? sScramble : null,
      wait: waitText(),
      note: sProblem ? (
        <>
          {sNote}
          <span className="block" role="alert">
            {sProblem}
          </span>
        </>
      ) : (
        sNote
      ),
      bPenalty: bDecided && newest !== null,
      onOpen: () => setPeople(true),
      onResult,
      onSaved: (saved) => setOwn((o) => o && { ...o, saved: { sId: saved.id, sSessionId: saved.sessionId } }),
    });
  });
  useEffect(() => () => setTimerRace(null), []);

  // ---------------------------------------------------------------- the screen
  const bComing = nPlayers - 1 < aInvited.filter((i) => i.answer === "yes").length;
  const aMissing = game && isLobby(game) ? aInvited.filter((i) => i.answer !== "yes" || bComing) : [];
  const shown = over ?? game;
  const gameProps = { members, sMe, nDp, nClockMs, isBusy, aInvited: aMissing };
  const close = () => {
    // Without an answer a temporary session stays.
    byeRef.current = null;
    if (!bLeft) void room.leave();
    onExit(null);
  };
  const result = shown && raceResult(shown, sCode, sMe, 0);
  const bEnd = over !== null || (bLeft && session.temp !== null);
  const sEnd = over ? outcomeTitle(standing(over), sMe) : "Race left";
  return (
    <>
      {elSlot && shown && !bLeft && createPortal(<RaceBoard game={shown} {...gameProps} own={ownResult} bCounting={bCounting} onOpen={() => setPeople(true)} />, elSlot)}
      <Modal bSheet sTitle={`Race in ${eventName(event)}`} bOpen={bPeople && game !== null} onClose={() => setPeople(false)}>
        {bPeople && game && (
          <PeopleSheet
            game={game}
            {...gameProps}
            own={ownResult}
            sCode={sCode}
            onStart={() => send({ action: "start", nId })}
            onStop={() => {
              setPeople(false);
              send({ action: "stop", nId });
            }}
            onLeave={() => {
              setPeople(false);
              if (game.st !== "join" || !isLobby(game)) send({ action: "quit", nId });
              quit();
            }}
            onFriends={() => {
              setPeople(false);
              onFriends();
            }}
          />
        )}
      </Modal>
      <Modal bSheet sTitle="One thing first" bOpen={bAsked && bTyped && game !== null} onClose={() => bAsked && quit()}>
        {bAsked && bTyped && game && <NumberSheet game={game} own={ownBase} onJoin={() => join()} />}
      </Modal>
      <Modal bSheet sTitle="Leave the race?" bOpen={session.stray !== null} onClose={() => session.stray && session.backToRace()}>
        {session.stray && <StraySheet sName={session.stray.name} sEvent={eventName(event)} onBack={session.backToRace} onLeave={() => quit()} />}
      </Modal>
      {/* On another tab the results wait until the timer is back. */}
      <Modal bSheet sTitle={sEnd} bOpen={bEnd && elSlot !== null} onClose={() => bEnd && elSlot !== null && close()}>
        {bEnd && (
          <EndSheet
            result={result}
            over={over}
            game={bLeft ? null : game}
            bOthers={members.some((m) => m.pid !== sMe && m.bActive)}
            sMe={sMe}
            nDp={nDp}
            nClockMs={nClockMs}
            isBusy={isBusy}
            session={session}
            onMore={() => send({ action: "more", nId })}
            onAgain={(base) => send({ action: "again", nId, base })}
            onJoin={join}
            onProblem={() => onExit("The solves could not be moved. They are in the race's session.")}
          />
        )}
      </Modal>
    </>
  );
}
