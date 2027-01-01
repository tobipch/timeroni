"use client";
import { useEffect, useEffectEvent, useRef } from "react";
import { GameScreen } from "@/components/tools/play/GameScreen";
import type { Invited } from "@/components/tools/play/GameView";
import { Middle, S_BIG_BUTTON } from "@/components/tools/play/parts";
import { usePlayRoom } from "@/components/tools/play/usePlayRoom";
import { RoomPage } from "@/components/tools/RoomParts";
import { useWakeLock } from "@/components/useWakeLock";
import { setTimerTaken } from "@/lib/friends/timerLink";
import type { PlayIdentity, PlayState } from "@/lib/play/client";
import { isLobby, standing } from "@/lib/play/game";
import type { PgGame } from "@/lib/play/protocol";
import { raceResult, saveRace } from "@/lib/play/raceLog";
import type { RoomProblem } from "@/lib/rooms/client";

/** Everybody asked has answered: a moment to see it, then the race starts. */
const N_START_MS = 1200;

interface Props {
  identity: PlayIdentity;
  initial: PlayState;
  /** Who was asked (only on the device that asked). */
  aInvited: readonly Invited[];
  onActive: (bActive: boolean) => void;
  onWon: (game: PgGame, sCode: string) => void;
  onExit: (problem: RoomProblem | null) => void;
}

/** A race between friends, over whatever tab is open. Whoever closes it leaves its room. */
export function RaceHost({ identity, initial, aInvited, onActive, onWon, onExit }: Props) {
  const room = usePlayRoom(identity, initial, onExit);
  const { state, send, setPaused } = room;
  const { game } = state;
  const sMe = identity.pid;
  useWakeLock();
  useEffect(() => {
    const elHtml = document.documentElement;
    elHtml.dataset.tool = "";
    elHtml.dataset.race = "";
    setTimerTaken(true);
    return () => {
      delete elHtml.dataset.tool;
      delete elHtml.dataset.race;
      setTimerTaken(false);
    };
  }, []);

  const close = () => {
    // Gone before the last penalties were in: it counts as it stands.
    if (game) tellOwnWin(game);
    void room.leave();
    onExit(null);
  };

  const toldRef = useRef(0);
  const tellOwnWin = (over: PgGame) => {
    if (toldRef.current === over.nId || standing(over).winner !== sMe) return;
    toldRef.current = over.nId;
    onWon(over, state.code);
  };

  // Everyone who was asked is here or said no: nobody has to press Start.
  const aComing = aInvited.filter((i) => i.answer !== "no");
  const bAll = game !== null && isLobby(game) && game.by === sMe && game.players.length >= 2 && game.players.length - 1 >= aComing.length;
  const nId = game?.nId ?? 0;
  useEffect(() => {
    if (!bAll) return;
    const nTimeout = window.setTimeout(() => send({ action: "start", nId }), N_START_MS);
    return () => window.clearTimeout(nTimeout);
  }, [bAll, nId, send]);

  const tellWin = useEffectEvent(tellOwnWin);
  useEffect(() => {
    if (game?.st === "end") tellWin(game);
  }, [game]);

  // Kept from the first round on: a race that is left or interrupted can be looked at, too.
  const sMyCode = state.code;
  useEffect(() => {
    const race = game && raceResult(game, sMyCode, sMe, Date.now());
    if (race) saveRace(race);
  }, [game, sMyCode, sMe]);

  // Who said yes and is not here yet is on the way.
  const bComing = (game?.players.length ?? 1) - 1 < aInvited.filter((i) => i.answer === "yes").length;
  const aMissing = game && isLobby(game) ? aInvited.filter((i) => i.answer !== "yes" || bComing) : [];
  return (
    <RoomPage sTestId="friends-race">
      {game ? (
        <GameScreen
          key={game.nId}
          identity={identity}
          room={room}
          view={game}
          aInvited={aMissing}
          onActive={(bActive) => {
            setPaused(bActive);
            onActive(bActive);
          }}
          onBack={close}
        />
      ) : (
        <div className="flex h-full flex-col p-4">
          <Middle sTitle="The race is over">
            <button type="button" className={`${S_BIG_BUTTON} mt-2 max-w-60`} onClick={close}>
              Back to the timer
            </button>
          </Middle>
        </div>
      )}
    </RoomPage>
  );
}
