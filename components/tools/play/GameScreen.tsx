"use client";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { CloseIcon, HeartIcon, VersusIcon } from "@/components/Icons";
import { Modal } from "@/components/Modal";
import { InviteSheet } from "@/components/tools/battle/InviteSheet";
import { Segmented } from "@/components/tools/RoomParts";
import { RoomTimer, type RoomResult, type RoomTimerTexts } from "@/components/tools/RoomTimer";
import { useSaveToSession } from "@/components/tools/SaveToSession";
import { useScrambleForRoom } from "@/components/tools/useScrambleForRoom";
import { foldFeed } from "@/lib/play/feed";
import type { PlayIdentity } from "@/lib/play/client";
import { canStop, isIn, isLobby, missing, resultMs, standing } from "@/lib/play/game";
import type { A_REACTIONS, PgGame } from "@/lib/play/protocol";
import { M_GAME_NAME } from "@/lib/play/texts";
import { N_MP_DNF } from "@/lib/prestige/rules";
import { raceResult } from "@/lib/play/raceLog";
import { usePrecision } from "@/lib/settings/settings";
import { DNF } from "@/lib/stats/average";
import { formatMs, formatResult } from "@/lib/timer/time";
import { Feed, FeedTicker } from "./Feed";
import { useOwnBase } from "./GameOptions";
import { GameBar, GameMiddle, GameRows, type Invited } from "./GameView";
import { RaceResults } from "./RaceResults";
import { PbNotice } from "./Notices";
import { S_BIG_BUTTON, S_LINK } from "./parts";
import { roundKey, usePlaySolves } from "./usePlaySolves";
import type { usePlayRoom } from "./usePlayRoom";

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

/** One screen: on phones a column, on wide screens the timer left, people and PBs right. */
const S_ROOM = "mx-auto flex h-full w-full max-w-xl flex-col gap-2.5 px-4 pt-[calc(env(safe-area-inset-top)+12px)] pb-[max(12px,env(safe-area-inset-bottom))] min-[900px]:grid min-[900px]:max-w-[1080px] min-[900px]:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] min-[900px]:grid-rows-[auto_auto_minmax(0,1fr)] min-[900px]:gap-x-10";
/** The list on top gives way to a long scramble (down to two and a half rows), a notice in its place does not. */
const S_TOP = "relative min-[900px]:col-start-2 min-[900px]:row-start-2";
const S_MAIN = "flex flex-col gap-2.5 min-[900px]:col-start-1 min-[900px]:row-span-2 min-[900px]:row-start-2 min-[900px]:min-h-0";

type Sheet = "feed" | "leave";

interface Props {
  identity: PlayIdentity;
  /** The room, joined by the parent. */
  room: ReturnType<typeof usePlayRoom>;
  /** The room's game. */
  view: PgGame;
  /** Friends who were asked for this race. */
  aInvited?: readonly Invited[];
  /** An attempt runs: nothing else may change on the screen. */
  onActive: (bActive: boolean) => void;
  /** Out of the room. */
  onBack: () => void;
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
 * A race between friends or a Battle royale on the whole screen (approved prototype 2026-12-31). Nothing changes on
 * it during an own solve (useRoom keeps the answers).
 */
export function GameScreen({ identity, room, view, aInvited = [], onActive, onBack }: Props) {
  const { state, send, sendOnce } = room;
  const { game, members, nClockMs } = state;
  const sMe = identity.pid;
  const nDp = usePrecision();
  const bRoyale = state.kind === "royale";
  const me = members.find((m) => m.pid === sMe);

  const busyRef = useRef(false);
  const isBusy = useCallback(() => busyRef.current, []);
  const onTimerActive = (bActive: boolean) => {
    busyRef.current = bActive;
    onActive(bActive);
  };
  const bInRound = view.st === "solve" && isIn(view, sMe);
  const saveTool = bRoyale ? "playground" : "race";
  const saving = useSaveToSession(saveTool);
  const solves = usePlaySolves(view.event, saveTool, saving.save, send);
  const { last } = solves;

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

  // Whoever opens the room wants to play. Only without an own number they have to say it.
  const ownBase = useOwnBase(game?.event ?? "333", game?.fair ?? "real");
  const bAutoJoin = me?.bActive === true && game !== null && isLobby(game) && !game.players.some((p) => p.pid === sMe) && !game.aNo.includes(sMe) && ownBase.bReady;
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

  // What everyone should see: PBs, one after the other.
  const [nClosed, setClosed] = useState(state.rounds.at(-1)?.n ?? 0);
  const closeNotice = useCallback((n: number) => setClosed((nOld) => Math.max(nOld, n)), []);
  const aPbs = foldFeed(state.rounds).filter((i) => i.k === "pb" && i.n > nClosed);
  // A newer PB of the same person takes the place of the older one.
  const notice = aPbs.filter((i) => !aPbs.some((later) => later.pid === i.pid && later.n > i.n)).slice(-N_NOTICES_MAX)[0];

  const [bInvite, setInvite] = useState(false);
  const [sheet, setOpenSheet] = useState<Sheet | null>(null);
  // The last one stays rendered while it closes.
  const [shown, setShown] = useState<Sheet>("leave");
  const setSheet = (next: Sheet | null) => {
    setOpenSheet(next);
    if (next) setShown(next);
  };
  const sRound = roundKey(view);
  const newest = last && last.event === view.event && last.sRound === sRound ? last : null;
  const ownResult = newest ? { ms: newest.nTimeMs, pen: newest.penalty } : undefined;
  const mine = view.cur.res[sMe] ?? ownResult;

  const sScramble = view.cur.scramble;
  const onSubmit = (_nMs: number, result: RoomResult): Promise<boolean> => {
    if (!sScramble) return Promise.resolve(false);
    solves.add(view.event, sScramble, result, { game: view, sNext: nextScramble()?.scramble });
    return Promise.resolve(true);
  };

  const quitGame = () => {
    setSheet(null);
    if (!bRoyale) send({ action: "quit", nId: nGameId });
    onBack();
  };
  const onCloseButton = () => {
    if (canStop(view, sMe) && view.players.filter((p) => !p.nOut && !p.bLeft).length === 2) return send({ action: "stop", nId: view.nId });
    if (view.st === "end" || standing(view).bOver || !isIn(view, sMe) || isLobby(view)) return onBack();
    setSheet("leave");
  };
  const sProblem = room.problem === "offline" ? "No connection. Retrying..." : room.problem === "rate" ? "Too many requests. Wait a moment." : room.problem ? "Something went wrong. Retrying..." : null;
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
  if (newest?.bMisstart) note = timerNote("Too fast to be real, so it is not sent as a PB");
  else if (newest && newest.pbs.length > 0) note = timerNote("New PB", "font-semibold text-pb-text");
  const nMyMs = mine ? (resultMs(mine) === DNF ? N_MP_DNF : resultMs(mine)) : null;
  const timer = bInRound && (
    <RoomTimer
      key={view.nId}
      t={T}
      formatTime={formatTime}
      sTestPrefix="play"
      sScramble={sScramble}
      bCanStart={!mine}
      nMyMs={nMyMs}
      aWaitingFor={missing(view).filter((p) => p.pid !== sMe && !view.aDone.includes(p.pid)).map((p) => p.name)}
      nRound={view.nRound}
      onSubmit={onSubmit}
      onActive={onTimerActive}
      onOwnResult={() => undefined}
      onRunning={() => void sendOnce({ action: "live", bOn: true })}
      bBlocked={sheet !== null || bInvite}
      bAuto
      sRestText={newest ? formatResult(newest.nTimeMs, newest.penalty, nDp) : undefined}
      note={note}
      footer={penaltyRow}
    />
  );

  const icon = view.type === "royale" ? <HeartIcon width="18" height="18" /> : <VersusIcon width="20" height="20" />;
  // Over: every round instead of the list (user request 2027-01-01).
  const result = view.st === "end" || (view.st === "result" && standing(view).bOver) ? raceResult(view, state.code, sMe, 0) : null;
  const gameProps = { sMe, nDp, nClockMs, isBusy, members, own: ownResult, aInvited };
  const feedProps = { aLog: state.rounds, sMe, nDp, onReact: (id: string, word: (typeof A_REACTIONS)[number] | null) => send({ action: "react", id, word }) };
  return (
    <div className={S_ROOM} data-testid="play-room">
      <header className="flex shrink-0 items-center gap-2 min-[900px]:col-span-2">
        <h1 className="flex h-[35px] min-w-0 items-center gap-1.5 rounded-md bg-surface-2 pr-3.5 pl-2 font-medium">
          <span className="shrink-0">{icon}</span>
          <span className="truncate">{M_GAME_NAME[view.type]}</span>
        </h1>
        {bRoyale && (
          <span className="font-mono text-[15px] text-muted" data-testid="play-code">
            {state.code}
          </span>
        )}
        <span className="flex-1" />
        {bRoyale && view.st === "join" && (
          <button type="button" className={S_LINK} onClick={() => setInvite(true)}>
            Invite
          </button>
        )}
        <button type="button" className="grid h-11 w-11 shrink-0 place-items-center" aria-label={!bRoyale ? "Leave the race" : "Leave the room"} onClick={onCloseButton}>
          <span className="grid h-[35px] w-[35px] place-items-center rounded-full bg-surface-2 text-muted shadow">
            <CloseIcon />
          </span>
        </button>
      </header>

      <div className={`${S_TOP} ${result ? "min-h-0" : notice ? "shrink-0" : "min-h-[112px]"} ${bRoyale ? "h-[300px] min-[900px]:row-span-2 min-[900px]:h-auto min-[900px]:min-h-0 [@media(max-height:700px)_and_(max-width:899px)]:h-[252px]" : result ? "flex flex-auto flex-col min-[900px]:max-h-[60vh]" : "h-[250px] [@media(max-height:700px)]:h-[204px]"}`}>
        {notice?.k === "pb" && sheet === null && !bInvite && <PbNotice key={notice.n} item={notice} sMe={sMe} nDp={nDp} onClose={closeNotice} />}
        {result ? (
          <RaceResults race={result} nDp={nDp} />
        ) : (
          <div className="h-full">
            <GameRows game={view} {...gameProps} />
          </div>
        )}
      </div>

      <div className={`${result ? "shrink-0" : "flex-1"} ${S_MAIN}`}>
        {sProblem && (
          <p className="rounded-xl bg-holding/15 px-4 py-2.5 text-sm" role="alert">
            {sProblem}
          </p>
        )}
        <GameBar game={view} sMe={sMe} nClockMs={nClockMs} isBusy={isBusy} onStop={() => send({ action: "stop", nId: view.nId })} />
        {timer}
        {!bInRound && (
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
              onBack={onBack}
            />
            {view.st === "result" && penaltyRow && <div className="flex">{penaltyRow}</div>}
          </>
        )}
        {!bRoyale && (
          <button type="button" className="flex h-[46px] min-w-0 shrink-0 items-center rounded-xl bg-surface-2 px-3.5 text-[15px] min-[900px]:hidden" onClick={() => setSheet("feed")} data-testid="play-ticker">
            <FeedTicker aLog={state.rounds} sMe={sMe} nDp={nDp} />
            <span className="sr-only">, open all PBs</span>
          </button>
        )}
      </div>
      {!bRoyale && (
        <div className="hidden min-h-0 flex-col min-[900px]:col-start-2 min-[900px]:row-start-3 min-[900px]:flex">
          <Feed {...feedProps} />
        </div>
      )}

      {bRoyale && <InviteSheet sCode={state.code} tool={{ id: "royale", sName: "Battle royale" }} bOpen={bInvite} onClose={() => setInvite(false)} />}
      <Modal bSheet sTitle={shown === "feed" ? "PBs and results" : "Leave the game?"} bOpen={sheet !== null} onClose={() => setSheet(null)}>
        {shown === "feed" && (
          <div className="flex h-[min(70dvh,560px)] flex-col">
            <Feed {...feedProps} />
          </div>
        )}
        {shown === "leave" && <LeaveSheet sText={view.st === "join" ? "The others can still race." : view.type === "race" && view.n === 0 ? "The others race on. Your points stay on the board." : "You are out then. The others play on."} onLeave={quitGame} />}
      </Modal>
    </div>
  );
}
