"use client";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDownIcon, CloseIcon, HeartIcon, PlaygroundIcon, VersusIcon } from "@/components/Icons";
import { Modal } from "@/components/Modal";
import { PuzzleIcon } from "@/components/PuzzleIcon";
import { InviteSheet } from "@/components/tools/battle/InviteSheet";
import { RoomSwitch, Segmented } from "@/components/tools/RoomParts";
import { RoomTimer, type RoomResult, type RoomTimerTexts } from "@/components/tools/RoomTimer";
import { SessionSelect, useSaveToSession } from "@/components/tools/SaveToSession";
import { useScrambleForRoom } from "@/components/tools/useScrambleForRoom";
import { useWakeLock } from "@/components/useWakeLock";
import { foldFeed } from "@/lib/play/feed";
import type { PlayIdentity, PlayState } from "@/lib/play/client";
import { canStop, isIn, missing, resultMs, standing } from "@/lib/play/game";
import { eventName, M_GAME_NAME } from "@/lib/play/texts";
import { N_MP_DNF } from "@/lib/prestige/rules";
import type { RoomProblem } from "@/lib/rooms/client";
import { A_TIMED_EVENTS, type EventId } from "@/lib/scramble/events";
import { usePrecision } from "@/lib/settings/settings";
import { DNF } from "@/lib/stats/average";
import { lastAverage } from "@/lib/stats/rolling";
import { formatAverageMs, formatMs, formatResult } from "@/lib/timer/time";
import { Feed, FeedTicker } from "./Feed";
import { RaceSetup, useOwnBase } from "./GameOptions";
import { GameBar, GameMiddle, GameRows } from "./GameView";
import { Offer, PbNotice } from "./Notices";
import { Middle, S_BIG_BUTTON, S_FIELD, S_LINK } from "./parts";
import { PeopleList, WhoSheet } from "./People";
import { useOwnScramble } from "./useOwnScramble";
import { roundKey, usePlaySolves, type Dare } from "./usePlaySolves";
import { usePlayRoom } from "./usePlayRoom";

const T: RoomTimerTexts = {
  scrambleLoading: "Generating scramble...",
  running: "Tap anywhere to stop",
  tapStart: "Hold and release to start",
  waitingFor: (sNames) => `Waiting for ${sNames}...`,
  sent: "Done",
  redo: "Redo",
  send: "Send",
  typed: "Enter time",
  typedPh: "9.52, 952 or DNF",
  typedOff: "Back to the timer",
};

/** PBs that came while nobody looked (a locked phone): only the newest ones are shown one after the other. */
const N_NOTICES_MAX = 3;

/** One screen: on phones a column, on wide screens the timer left, people and messages right. */
const S_ROOM = "mx-auto flex h-full w-full max-w-xl flex-col gap-2.5 px-4 pt-[calc(env(safe-area-inset-top)+12px)] pb-[max(12px,env(safe-area-inset-bottom))] min-[900px]:grid min-[900px]:max-w-[1080px] min-[900px]:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] min-[900px]:grid-rows-[auto_auto_minmax(0,1fr)] min-[900px]:gap-x-10";
/** The list on top gives way to a long scramble (down to two and a half rows), a notice in its place does not. */
const S_TOP = "relative min-[900px]:col-start-2 min-[900px]:row-start-2";
const S_MAIN = "flex flex-1 flex-col gap-2.5 min-[900px]:col-start-1 min-[900px]:row-span-2 min-[900px]:row-start-2 min-[900px]:min-h-0";

type Sheet = { id: "event" } | { id: "feed" } | { id: "leave" } | { id: "race"; sChallenge: string | null } | { id: "who"; sPid: string };

interface Props {
  identity: PlayIdentity;
  initial: PlayState;
  /** Out of the room (left, or it is gone). */
  onExit: (problem: RoomProblem | null) => void;
}

/** What to solve in the Playground, and where the solves are saved. */
function EventSheet({ event, saving, onPick }: { event: EventId | null; saving: ReturnType<typeof useSaveToSession>; onPick: (event: EventId | null) => void }) {
  const { choice, change } = saving;
  const button = (bOn: boolean) => `flex min-h-12 min-w-0 items-center gap-2.5 rounded-[14px] px-3 text-left font-semibold ${bOn ? "bg-fg text-bg" : "bg-surface-2"}`;
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2" role="group" aria-label="Event" data-testid="play-events">
        {A_TIMED_EVENTS.map((e) => (
          <button key={e.id} type="button" aria-pressed={e.id === event} className={button(e.id === event)} onClick={() => onPick(e.id)}>
            <PuzzleIcon event={e.id} nSize={22} />
            <span className="truncate">{e.name}</span>
          </button>
        ))}
        <button type="button" aria-pressed={event === null} className={`col-span-2 ${button(event === null)}`} onClick={() => onPick(null)}>
          <span>
            Only hang out
            <span className="block text-sm font-normal opacity-80">No timer, more room for messages</span>
          </span>
        </button>
      </div>
      <RoomSwitch bRow sLabel="Add to my session" bOn={choice.bOn} onChange={(bOn) => change({ ...choice, bOn })} />
      {choice.bOn && event && <SessionSelect tool="playground" sEvent={event} choice={choice} onChoice={change} sClassName={S_FIELD} />}
    </div>
  );
}

/** Leaving a game that still runs. */
function LeaveSheet({ sText, onLeave }: { sText: string; onLeave: () => void }) {
  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted">{sText}</p>
      <button type="button" className={S_BIG_BUTTON} onClick={onLeave}>
        Leave
      </button>
    </div>
  );
}

/**
 * A joined Playground (everyone solves what they like, messages, PBs, races) or Battle royale room (approved
 * prototype 2026-12-31). Nothing changes on the screen during an own solve (useRoom keeps the answers).
 */
export function PlayRoom({ identity, initial, onExit }: Props) {
  useWakeLock();
  const room = usePlayRoom(identity, initial, onExit);
  const { state, send, sendOnce } = room;
  const { game, members, nClockMs } = state;
  const sMe = identity.pid;
  const nDp = usePrecision();
  const bRoyale = state.kind === "royale";
  const me = members.find((m) => m.pid === sMe);
  const aOthers = members.filter((m) => m.bActive && m.pid !== sMe);

  const busyRef = useRef(false);
  const isBusy = useCallback(() => busyRef.current, []);
  const { setPaused } = room;
  const onActive = (bActive: boolean) => {
    busyRef.current = bActive;
    setPaused(bActive);
  };

  // The game on the screen: a royale always, a race once this player is in it (or watches it).
  const [nShownGame, setShownGame] = useState<number | null>(null);
  const [nJoinedGame, setJoinedGame] = useState<number | null>(null);
  if (game && game.nId !== nJoinedGame && game.players.some((p) => p.pid === sMe)) {
    setJoinedGame(game.nId);
    setShownGame(game.nId);
  }
  const view = game && (bRoyale || nShownGame === game.nId) ? game : null;
  const bInRound = view !== null && view.st === "solve" && isIn(view, sMe);

  const [event, setOwnEvent] = useState<EventId | null>((me?.event as EventId | null | undefined) ?? null);
  const solveEvent = view ? view.event : event;
  const saving = useSaveToSession("playground");
  const solves = usePlaySolves(solveEvent, saving.save, send);
  const { last, nBest, bLoaded } = solves;
  const own = useOwnScramble(bRoyale ? null : event);
  const [dare, setDare] = useState<Dare | null>(null);
  /** The own time next to the one of the person whose scramble it was. */
  const [compared, setCompared] = useState<{ id: string | null; sText: string } | null>(null);

  // The best single belongs to the event: known once this device has read its solves.
  const bOwnMode = !bRoyale && !view;
  useEffect(() => {
    if (bOwnMode && bLoaded && event) send({ action: "event", event, best: nBest });
  }, [bOwnMode, bLoaded, event, nBest, send]);
  const pickEvent = (next: EventId | null) => {
    if (next === event) return;
    setOwnEvent(next);
    setDare(null);
    send({ action: "event", event: next, best: null });
  };

  // The shared scramble of a round comes from one of the players' devices.
  const usedRef = useRef(new Set<string>());
  const sShared = game?.cur.scramble ?? null;
  useEffect(() => {
    if (sShared) usedRef.current.add(sShared);
  }, [sShared]);
  const bPlaying = game !== null && game.st !== "end" && isIn(game, sMe);
  const nextScramble = useScrambleForRoom({
    bNeeded: bPlaying && game.st === "solve" && sShared === null,
    bFirst: game?.players.find((p) => !p.nOut && !p.bLeft)?.pid === sMe,
    event: game?.event ?? "333",
    sFor: game ? roundKey(game) : "",
    bPrepare: bPlaying,
    isUsed: (s) => usedRef.current.has(s),
    send: (scramble) => (game ? sendOnce({ action: "scramble", nId: game.nId, nRound: game.nRound, scramble }) : Promise.resolve(false)),
  });

  // Battle royale: whoever opens the room wants to play. Only without an own number they have to say it.
  const ownBase = useOwnBase(game?.event ?? "333", game?.fair ?? "real");
  const bAutoJoin = bRoyale && me?.bActive === true && game?.st === "join" && !game.players.some((p) => p.pid === sMe) && !game.aNo.includes(sMe) && ownBase.bReady;
  const answeredRef = useRef(0);
  const nGameId = game?.nId ?? 0;
  const sendJoin = (base = ownBase.base ?? null) => send({ action: "answer", nId: nGameId, bYes: true, base: game?.fair === "real" ? null : base });
  const sendJoinRef = useRef(sendJoin);
  useEffect(() => {
    sendJoinRef.current = sendJoin;
  });
  useEffect(() => {
    if (!bAutoJoin || answeredRef.current === nGameId) return;
    answeredRef.current = nGameId;
    sendJoinRef.current();
  }, [bAutoJoin, nGameId]);

  // What everyone should see: a question for a race, then PBs, one after the other.
  const [nAnswered, setAnswered] = useState<number | null>(null);
  const offer = !bRoyale && game?.st === "join" && game.nId !== nAnswered && game.aAsked.includes(sMe) && !game.aNo.includes(sMe) && !game.players.some((p) => p.pid === sMe) ? game : null;
  const [nClosed, setClosed] = useState(initial.rounds.at(-1)?.n ?? 0);
  const closeNotice = useCallback((n: number) => setClosed((nOld) => Math.max(nOld, n)), []);
  const aPbs = foldFeed(state.rounds).filter((i) => i.k === "pb" && i.n > nClosed);
  // A newer PB of the same person takes the place of the older one.
  const notice = aPbs.filter((i) => !aPbs.some((later) => later.pid === i.pid && later.n > i.n)).slice(-N_NOTICES_MAX)[0];

  const [bInvite, setInvite] = useState(false);
  const [sheet, setOpenSheet] = useState<Sheet | null>(null);
  // The last one stays rendered while it closes.
  const [shown, setShown] = useState<Sheet>({ id: "event" });
  const setSheet = (next: Sheet | null) => {
    setOpenSheet(next);
    if (next) setShown(next);
  };
  const person = shown.id === "who" ? members.find((m) => m.pid === shown.sPid) : undefined;

  const sRound = view ? roundKey(view) : null;
  const newest = last && last.event === solveEvent && last.sRound === sRound ? last : null;
  const ownResult = view && newest ? { ms: newest.nTimeMs, pen: newest.penalty } : undefined;
  const mine = view?.cur.res[sMe] ?? ownResult;

  const sScramble = view ? view.cur.scramble : (dare?.sScramble ?? own.sScramble);
  const onSubmit = (_nMs: number, result: RoomResult): Promise<boolean> => {
    if (!solveEvent || !sScramble) return Promise.resolve(false);
    if (view) solves.add(solveEvent, sScramble, result, { game: view, sNext: nextScramble()?.scramble }, null);
    else {
      solves.add(solveEvent, sScramble, result, null, dare);
      if (dare) setCompared({ id: null, sText: `${dare.name} did ${dare.sResult}` });
      else {
        setCompared(null);
        own.next();
      }
      setDare(null);
    }
    return Promise.resolve(true);
  };

  const leaveRoom = () => {
    void room.leave();
    onExit(null);
  };
  const backToRoom = () => (bRoyale ? leaveRoom() : setShownGame(null));
  const quitGame = () => {
    setSheet(null);
    if (bRoyale) return leaveRoom();
    send({ action: "quit", nId: nGameId });
    setShownGame(null);
  };
  const onCloseButton = () => {
    if (!view) return leaveRoom();
    if (canStop(view, sMe) && view.players.filter((p) => !p.nOut && !p.bLeft).length === 2) return send({ action: "stop", nId: view.nId });
    if (view.st === "end" || !isIn(view, sMe) || (bRoyale && view.st === "join")) return backToRoom();
    setSheet({ id: "leave" });
  };
  const tryScramble = () => {
    const theirs = person?.log.at(-1);
    if (!person?.sScramble || !theirs || !person.event) return;
    pickEvent(person.event as EventId);
    setDare({ pid: person.pid, id: theirs.id, name: person.name, sResult: formatResult(theirs.ms, theirs.pen, nDp), sScramble: person.sScramble });
    setCompared(null);
    setSheet(null);
  };

  const sProblem = room.problem === "offline" ? "No connection. Retrying..." : room.problem === "rate" ? "Too many requests. Wait a moment." : room.problem ? "Something went wrong. Retrying..." : null;
  const bGameRuns = game !== null && game.st !== "end";
  const aRacing = new Set(bGameRuns && game.st !== "join" ? game.players.filter((p) => isIn(game, p.pid)).map((p) => p.pid) : []);
  const aLog = (me?.log ?? []).map(resultMs);
  const averageText = (n: number) => {
    const nValue = lastAverage(aLog, n);
    return nValue === null ? null : `ao${n} ${nValue === DNF ? "DNF" : formatAverageMs(nValue, nDp)}`;
  };
  const formatTime = (nMs: number) => (nMs === N_MP_DNF ? "DNF" : formatMs(nMs, nDp));

  const penaltyRow = newest && (
    <Segmented
      sLabel="Penalty of your last solve"
      sTestId="play-penalty"
      aOptions={[
        ["none", "OK"],
        ["plus2", "+2"],
        ["dnf", "DNF"],
      ]}
      value={newest.penalty}
      onPick={solves.fix}
      sClassName="bg-surface-2"
    />
  );
  const timerNote = (sLine: ReactNode, sClass = "") => <p className={`text-[15px] ${sClass}`}>{sLine}</p>;
  let note: ReactNode = null;
  if (!view && dare) note = timerNote(`Scramble of ${dare.name}, who did ${dare.sResult}`);
  else if (newest?.bMisstart) note = timerNote("Too fast to be real, so it is not sent as a PB");
  else if (newest && newest.pbs.length > 0) note = timerNote("New PB", "font-semibold text-pb-text");
  else if (!view && newest && compared) note = timerNote(compared.sText);
  const bTimer = view ? bInRound : event !== null;
  const nMyMs = mine ? (resultMs(mine) === DNF ? N_MP_DNF : resultMs(mine)) : null;
  const timer = bTimer && (
    <RoomTimer
      key={view ? `game-${view.nId}` : "own"}
      t={T}
      formatTime={formatTime}
      sTestPrefix="play"
      sScramble={sScramble}
      bCanStart={!view || !mine}
      nMyMs={view ? nMyMs : null}
      aWaitingFor={view ? missing(view).filter((p) => p.pid !== sMe && !view.aDone.includes(p.pid)).map((p) => p.name) : []}
      nRound={view ? view.nRound : 0}
      onSubmit={onSubmit}
      onActive={onActive}
      onOwnResult={() => undefined}
      onRunning={() => void sendOnce({ action: "live", bOn: true })}
      bBlocked={sheet !== null || bInvite}
      bAuto
      sRestText={newest ? formatResult(newest.nTimeMs, newest.penalty, nDp) : undefined}
      note={note}
      footer={penaltyRow}
    />
  );

  if (!me?.bActive) {
    return (
      <div className={S_ROOM} data-testid="play-room">
        <Middle sTitle="You are out of the room">
          <button type="button" className={`${S_BIG_BUTTON} mt-2 max-w-60`} onClick={() => void room.rejoin()}>
            Join again
          </button>
          <button type="button" className={S_LINK} onClick={() => onExit(null)}>
            Close
          </button>
        </Middle>
      </div>
    );
  }

  const icon = view ? view.type === "royale" ? <HeartIcon width="18" height="18" /> : <VersusIcon width="20" height="20" /> : <PlaygroundIcon />;
  const sTitle = view ? M_GAME_NAME[view.type] : "Playground";
  const gameProps = { sMe, nDp, nClockMs, isBusy, members, own: ownResult };
  const feedProps = { aLog: state.rounds, sMe, nDp, onSay: room.say };
  const M_TITLE: Record<Sheet["id"], string> = { event: "What do you want to do?", feed: "Messages and PBs", leave: "Leave the game?", race: "Race", who: person?.name ?? "Gone" };
  const bCanRace = !bGameRuns;

  return (
    <div className={S_ROOM} data-testid="play-room">
      <header className="flex shrink-0 items-center gap-2 min-[900px]:col-span-2">
        <h1 className="flex h-[35px] min-w-0 items-center gap-1.5 rounded-md bg-surface-2 pr-3.5 pl-2 font-medium">
          <span className="shrink-0">{icon}</span>
          <span className="truncate">{sTitle}</span>
        </h1>
        {bRoyale ? (
          <span className="font-mono text-[15px] text-muted" data-testid="play-code">
            {state.code}
          </span>
        ) : !view && game && game.st !== "join" ? (
          <button type="button" className={S_LINK} onClick={() => setShownGame(game.nId)}>
            {game.st === "end" ? "See result" : "Watch race"}
          </button>
        ) : (
          !view && <span className="shrink-0 text-sm text-muted">{aOthers.length + 1} here</span>
        )}
        <span className="flex-1" />
        {(!view || (bRoyale && view.st === "join")) && (
          <button type="button" className={S_LINK} onClick={() => setInvite(true)}>
            Invite
          </button>
        )}
        <button type="button" className="grid h-11 w-11 shrink-0 place-items-center" aria-label={view && !bRoyale ? "Leave the race" : "Leave the room"} onClick={onCloseButton}>
          <span className="grid h-[35px] w-[35px] place-items-center rounded-full bg-surface-2 text-muted shadow">
            <CloseIcon />
          </span>
        </button>
      </header>

      <div className={`${S_TOP} ${offer || notice ? "shrink-0" : "min-h-[112px]"} ${bRoyale ? "h-[300px] min-[900px]:row-span-2 min-[900px]:h-auto min-[900px]:min-h-0 [@media(max-height:700px)_and_(max-width:899px)]:h-[252px]" : "h-[250px] [@media(max-height:700px)]:h-[204px]"}`}>
        {offer ? (
          <Offer
            key={offer.nId}
            game={offer}
            onAnswer={(bYes, base) => {
              setAnswered(offer.nId);
              send({ action: "answer", nId: offer.nId, bYes, base });
            }}
          />
        ) : (
          notice?.k === "pb" && sheet === null && !bInvite && <PbNotice key={notice.n} item={notice} sMe={sMe} nDp={nDp} bStrip={view !== null} onClose={closeNotice} onReact={(id, word) => send({ action: "react", id, word })} />
        )}
        <div className={`h-full ${offer || (notice && !view && sheet === null && !bInvite) ? "invisible" : ""}`}>
          {view ? <GameRows game={view} {...gameProps} /> : <PeopleList aOthers={aOthers} aRacing={aRacing} nClockMs={nClockMs} nDp={nDp} isBusy={isBusy} onPick={(sPid) => setSheet({ id: "who", sPid })} />}
        </div>
      </div>

      <div className={`${S_MAIN} ${!view && event === null ? "min-h-0" : ""}`}>
        {sProblem && (
          <p className="rounded-xl bg-holding/15 px-4 py-2.5 text-sm" role="alert">
            {sProblem}
          </p>
        )}
        {view ? (
          <GameBar game={view} sMe={sMe} nClockMs={nClockMs} isBusy={isBusy} onStop={() => send({ action: "stop", nId: view.nId })} />
        ) : (
          <div className="flex min-h-11 items-center justify-between gap-2.5">
            <button type="button" className="flex min-h-11 items-center gap-1 font-semibold" onClick={() => setSheet({ id: "event" })} data-testid="play-event">
              {event ? eventName(event) : "Only hanging out"}
              <ChevronDownIcon />
            </button>
            <span className="font-mono text-[15px] whitespace-nowrap text-muted">{event ? [averageText(5), averageText(12)].filter(Boolean).join("  ") : ""}</span>
          </div>
        )}
        {timer}
        {view && !bInRound && (
          <>
            <GameMiddle
              key={view.nId}
              game={view}
              {...gameProps}
              sCode={state.code}
              onJoin={sendJoin}
              onStart={() => send({ action: "start", nId: view.nId })}
              onStop={() => send({ action: "stop", nId: view.nId })}
              onMore={() => send({ action: "more", nId: view.nId })}
              onAgain={(base) => send({ action: "again", nId: view.nId, base })}
              onBack={backToRoom}
            />
            {view.st === "result" && !standing(view).bOver && penaltyRow && <div className="flex">{penaltyRow}</div>}
          </>
        )}
        {!view && event === null && (
          <div className="flex min-h-[260px] flex-1 flex-col min-[900px]:hidden">
            <Feed {...feedProps} />
          </div>
        )}
        {!bRoyale && (
          <div className="flex shrink-0 gap-2">
            {(view !== null || event !== null) && (
              <button type="button" className="flex h-[46px] min-w-0 flex-1 items-center rounded-xl bg-surface-2 px-3.5 text-[15px] min-[900px]:hidden" onClick={() => setSheet({ id: "feed" })} data-testid="play-ticker">
                <FeedTicker aLog={state.rounds} sMe={sMe} nDp={nDp} />
                <span className="sr-only">, open messages and PBs</span>
              </button>
            )}
            {!view && (
              <button
                type="button"
                disabled={!bCanRace || aOthers.length === 0}
                className={`h-[46px] rounded-xl bg-accent px-[18px] text-[15px] font-semibold text-white disabled:opacity-50 min-[900px]:flex-1 ${event === null ? "flex-1" : "shrink-0"}`}
                onClick={() => setSheet({ id: "race", sChallenge: null })}
              >
                Race
              </button>
            )}
          </div>
        )}
      </div>
      {!bRoyale && (
        <div className="hidden min-h-0 flex-col min-[900px]:col-start-2 min-[900px]:row-start-3 min-[900px]:flex">
          <Feed {...feedProps} />
        </div>
      )}

      <InviteSheet sCode={state.code} tool={bRoyale ? { id: "royale", sName: "Battle royale" } : { id: "playground", sName: "Playground" }} bOpen={bInvite} onClose={() => setInvite(false)}>
        {!bRoyale && <p className="text-center text-sm text-balance text-muted">The room and its messages stay for a day after the last person has left.</p>}
      </InviteSheet>
      <Modal bSheet sTitle={M_TITLE[shown.id]} sSubtitle={shown.id === "who" && person?.event ? eventName(person.event) : undefined} bOpen={sheet !== null} onClose={() => setSheet(null)}>
        {shown.id === "event" && (
          <EventSheet
            event={event}
            saving={saving}
            onPick={(next) => {
              pickEvent(next);
              setSheet(null);
            }}
          />
        )}
        {shown.id === "feed" && (
          <div className="flex h-[min(70dvh,560px)] flex-col">
            <Feed {...feedProps} />
          </div>
        )}
        {shown.id === "leave" && <LeaveSheet sText={view?.st === "join" ? "The others can still race." : view?.type === "race" && view.n === 0 ? "The others race on. Your points stay on the board." : "You are out then. The others play on."} onLeave={quitGame} />}
        {shown.id === "race" && sheet !== null && (
          <RaceSetup
            aOthers={aOthers}
            sChallenge={shown.sChallenge}
            event={event ?? "333"}
            onAsk={(options) => {
              room.race(options);
              setSheet(null);
            }}
          />
        )}
        {shown.id === "who" &&
          (person ? (
            <WhoSheet
              key={person.pid}
              person={person}
              nDp={nDp}
              bCanChallenge={bCanRace}
              onChallenge={() => setSheet({ id: "race", sChallenge: person.pid })}
              onTry={tryScramble}
              onRemove={() => {
                setSheet(null);
                send({ action: "leave", target: person.pid });
              }}
            />
          ) : (
            <p className="text-muted">This person has left.</p>
          ))}
      </Modal>
    </div>
  );
}
