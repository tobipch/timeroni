"use client";
import { useCallback, useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { RoomPage } from "@/components/tools/RoomParts";
import { GameScreen } from "@/components/tools/play/GameScreen";
import { usePlayRoom } from "@/components/tools/play/usePlayRoom";
import { useWakeLock } from "@/components/useWakeLock";
import { useData } from "@/lib/data/client";
import type { PlayIdentity, PlayState } from "@/lib/play/client";
import { eventName, goalText, pbText } from "@/lib/play/texts";
import { connectRoom, markRoomSeen, setPlayground, setTimerTaken } from "@/lib/play/timerLink";
import type { RoomProblem } from "@/lib/rooms/client";
import { usePrecision } from "@/lib/settings/settings";
import type { TimerPhase } from "@/lib/timer/machine";
import { formatMs } from "@/lib/timer/time";
import { FriendsBar } from "./FriendsBar";
import { Overview } from "./Overview";
import { useNotice } from "./useNotice";
import { roomEvent, useTimerSolves, type Dare } from "./useTimerSolves";

const A_AT_REST: readonly TimerPhase[] = ["idle", "stopped", "result"];
const N_SEEN_MS = 60_000;

const S_WIDE = "(min-width: 1024px)";
const subscribeWide = (listener: () => void) => {
  const query = matchMedia(S_WIDE);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
};
const isWide = () => matchMedia(S_WIDE).matches;

interface Props {
  identity: PlayIdentity;
  initial: PlayState;
  bSignedOut: boolean;
  bOpen: boolean;
  elSlot: HTMLElement | null;
  onExit: (problem: RoomProblem | null) => void;
}

/** A joined room next to the timer: tells it about the own solves and shows what the others do. */
export function RoomRunner({ identity, initial, bSignedOut, bOpen, elSlot, onExit }: Props) {
  const room = usePlayRoom(identity, initial, onExit);
  const { state, send, sendOnce, setPaused } = room;
  const { game, members } = state;
  const sMe = identity.pid;
  const nDp = usePrecision();
  const session = useData().activeSession;
  const bWide = useSyncExternalStore(subscribeWide, isWide, () => false);

  // The own timer: while it is in use nothing changes on the screen.
  const phaseRef = useRef<TimerPhase>("idle");
  const isBusy = useCallback(() => !A_AT_REST.includes(phaseRef.current), []);
  const [nVersion, setVersion] = useState(0);
  const dareRef = useRef<Dare | null>(null);
  const takeDare = useCallback((sScramble: string) => {
    const dare = dareRef.current;
    if (dare?.sScramble !== sScramble) return null;
    dareRef.current = null;
    return dare;
  }, []);
  const onSolve = useEffectEvent(useTimerSolves(send, takeDare, nVersion));
  const onPhase = useEffectEvent((phase: TimerPhase) => {
    const before = phaseRef.current;
    phaseRef.current = phase;
    setPaused(isBusy());
    if (!roomEvent(session)) return;
    if (phase === "running") void sendOnce({ action: "live", bOn: true });
    // Ended without a solve (left the timer, a Stackmat set back).
    else if (before === "running" && phase === "idle") void sendOnce({ action: "live", bOn: false });
  });
  useEffect(() => connectRoom({ onPhase: (phase) => onPhase(phase), onSolve: (solve) => onSolve(solve) }), []);

  // Back into the room after a reload within the next hours.
  useEffect(() => {
    const nInterval = window.setInterval(() => markRoomSeen(Date.now()), N_SEEN_MS);
    return () => window.clearInterval(nInterval);
  }, []);
  useWakeLock();

  const leave = () => {
    void room.leave();
    onExit(null);
  };
  // Removed by somebody (whoever only was away is in again with the next poll), or signed out.
  const bOut = !members.some((m) => m.pid === sMe && m.bActive);
  const onOut = useEffectEvent(() => (bOut ? onExit(null) : leave()));
  useEffect(() => {
    if (bOut || bSignedOut) onOut();
  }, [bOut, bSignedOut]);

  // A race this player is in covers everything until it is closed.
  const [nClosedGame, setClosedGame] = useState(initial.game?.st === "end" ? initial.game.nId : 0);
  const race = game?.type === "race" && game.nId !== nClosedGame && game.players.some((p) => p.pid === sMe && !p.bLeft) ? game : null;
  const bRace = race !== null;
  useEffect(() => {
    if (!bRace) return;
    const elHtml = document.documentElement;
    elHtml.dataset.tool = "";
    elHtml.dataset.race = "";
    setTimerTaken(true);
    setPlayground({ bOpen: false });
    return () => {
      delete elHtml.dataset.tool;
      delete elHtml.dataset.race;
      setTimerTaken(false);
    };
  }, [bRace]);

  const offer = game?.type === "race" && game.st === "join" && game.aAsked.includes(sMe) && !game.aNo.includes(sMe) && !race ? game : null;
  const bPanel = bWide && elSlot !== null && !race;
  const notice = useNotice(state.rounds, sMe, elSlot === null || bRace || offer !== null, bOpen || bPanel, isBusy);
  const sBy = game?.players.find((p) => p.pid === game.by)?.name ?? "Somebody";

  let sKey = "";
  let content = null;
  if (room.problem) {
    sKey = "problem";
    content = "No connection, trying again";
  } else if (offer) {
    sKey = `offer${offer.nId}`;
    content = (
      <>
        <b>{sBy}</b> {offer.aAsked.length === 1 ? "challenges you" : "starts a race"}: {eventName(offer.event)}, {goalText(offer).toLowerCase()}
      </>
    );
  } else if (notice) {
    sKey = `n${notice.n}`;
    content =
      notice.k === "pb" ? (
        // The time is never cut off, only a long name. (All kinds of the PB are in the overview.)
        <span className="flex gap-1.5">
          <b className="truncate">{notice.name}</b>
          <span className="shrink-0">{pbText(notice.event, notice.pbs.slice(0, 1)).replace(/ single$/, "")} PB</span>
          <b className="shrink-0 font-mono">{formatMs(notice.pbs[0]?.ms ?? 0, nDp)}</b>
        </span>
      ) : (
        <>
          <b>{notice.name}</b> {notice.text}
        </>
      );
  }

  // On the timer of a wide screen the overview stands beside it.
  useEffect(() => {
    if (!bPanel) return;
    // It is not to come up as a sheet on the next tab.
    setPlayground({ bOpen: false });
    document.documentElement.dataset.playgroundPanel = "";
    return () => {
      delete document.documentElement.dataset.playgroundPanel;
    };
  }, [bPanel, bOpen]);

  if (race) {
    return (
      <RoomPage sTestId="playground-race">
        <GameScreen
          key={race.nId}
          identity={identity}
          room={room}
          view={race}
          onActive={setPaused}
          onBack={() => {
            setClosedGame(race.nId);
            // Its solves are in the sessions now.
            setVersion((n) => n + 1);
          }}
        />
      </RoomPage>
    );
  }
  return (
    <>
      {elSlot &&
        !bPanel &&
        createPortal(
          <FriendsBar nLive={members.filter((m) => m.bActive).length} sKey={sKey} onOpen={() => setPlayground({ bOpen: true })}>
            {content}
          </FriendsBar>,
          elSlot,
        )}
      <Overview
        room={room}
        sMe={sMe}
        session={session}
        offer={offer}
        bPanel={bPanel}
        bOpen={bOpen && !bPanel}
        isBusy={isBusy}
        onDare={(dare) => {
          dareRef.current = dare;
        }}
        onClose={() => setPlayground({ bOpen: false })}
        onLeave={leave}
      />
    </>
  );
}
