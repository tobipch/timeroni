"use client";
import { useEffect, useState, type FormEvent } from "react";
import { HeartIcon } from "@/components/Icons";
import { RoomPage, RoomSwitch } from "@/components/tools/RoomParts";
import { useSaveToSession } from "@/components/tools/SaveToSession";
import { ToolHeader } from "@/components/tools/ToolHeader";
import { useData } from "@/lib/data/client";
import { callPlay, loadPlayIdentity, savePlayIdentity, withRoom, type PlayCallResult, type PlayIdentity, type PlayState } from "@/lib/play/client";
import { playProblem } from "@/lib/play/texts";
import { codeSchema, N_NAME_MAX } from "@/lib/prestige/protocol";
import type { RoomProblem } from "@/lib/rooms/client";
import { A_TIMED_EVENTS, type EventId } from "@/lib/scramble/events";
import { GameScreen } from "./GameScreen";
import { RoyaleOptions, useOwnBase, type Options } from "./GameOptions";
import { Middle, S_BIG_BUTTON, S_FIELD, S_LINK } from "./parts";
import { usePlayRoom } from "./usePlayRoom";

const isRoomCode = (s: string): boolean => codeSchema.safeParse(s).success;
const isTimed = (event: EventId | undefined): event is EventId => A_TIMED_EVENTS.some((e) => e.id === event);

/** A joined Battle royale room. */
function RoyaleRoom({ identity, initial, onExit }: { identity: PlayIdentity; initial: PlayState; onExit: (problem: RoomProblem | null) => void }) {
  const room = usePlayRoom(identity, initial, onExit);
  const { state } = room;
  const close = () => {
    void room.leave();
    onExit(null);
  };
  if (!state.game || !state.members.some((m) => m.pid === identity.pid && m.bActive)) {
    return (
      <div className="flex h-full flex-col p-4" data-testid="play-room">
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
  return <GameScreen identity={identity} room={room} view={state.game} onActive={room.setPaused} onBack={close} />;
}

/**
 * Battle royale (Tools, user request, approved prototype 2026-12-31); it shares rooms, people and races' screen with the
 * Playground (components/playground). Lobby (name, code, the game's options), then the room.
 */
export function RoyaleTool({ sInvite = null, onClose }: { sInvite?: string | null; onClose: () => void }) {
  const [identity, setIdentity] = useState<PlayIdentity>(() => loadPlayIdentity("royale"));
  // An invite link (/tools?tool=royale&room=ABCD) wins over the last room of this device.
  const [sStartRoom] = useState(() => {
    const sCodeOfInvite = sInvite?.trim().toUpperCase() ?? "";
    return isRoomCode(sCodeOfInvite) ? sCodeOfInvite : identity.room;
  });
  const [joined, setJoined] = useState<PlayState | null>(null);
  const [problem, setProblem] = useState<RoomProblem | null>(null);
  const [bBusy, setBusy] = useState(() => Boolean(sStartRoom && identity.name));
  const [sCode, setCode] = useState(sStartRoom ?? "");

  const { activeSession } = useData();
  const sessionEvent = isTimed(activeSession?.event) ? activeSession.event : "333";
  const [picked, setPicked] = useState<Options | null>(null);
  const options: Options = picked ?? { event: sessionEvent, fair: "month", n: 3 };
  const own = useOwnBase(options.event, options.fair);
  const saving = useSaveToSession("playground");

  const update = (patch: Partial<PlayIdentity>) => {
    setIdentity((current) => {
      const next = { ...current, ...patch };
      savePlayIdentity("royale", next);
      return next;
    });
  };

  const finish = (result: PlayCallResult, sName: string) => {
    setBusy(false);
    if (!result.bOk) {
      setProblem(result.code);
      if (result.code === "room" || result.code === "auth") update({ room: null });
      return;
    }
    if (result.response.bUnchanged) return;
    const { state } = result.response;
    update({ room: state.code, name: sName, aRooms: withRoom(loadPlayIdentity("royale").aRooms, state.code) });
    setJoined(state);
  };
  const join = async (sRoom: string, sName: string) => {
    setBusy(true);
    setProblem(null);
    finish(await callPlay({ action: "join", pid: identity.pid, token: identity.token, code: sRoom, name: sName, event: sessionEvent }), sName);
  };

  // Into the invited room, or back into the last room after a reload (as long as it exists).
  // Without a name yet the code is filled in and the name field waits.
  useEffect(() => {
    const sName = identity.name;
    if (sStartRoom && !sName) document.getElementById("play-name")?.focus();
    if (!sStartRoom || !sName) return;
    let bCancelled = false;
    void callPlay({ action: "join", pid: identity.pid, token: identity.token, code: sStartRoom, name: sName, event: sessionEvent }).then((result) => {
      if (!bCancelled) finish(result, sName);
    });
    return () => {
      bCancelled = true;
    };
    // Once on open (the identity of this visit).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** The name, or the field takes the focus. */
  const readName = (): string | null => {
    const sName = identity.name.trim();
    if (!sName) document.getElementById("play-name")?.focus();
    return sName || null;
  };
  const onJoin = (e: FormEvent) => {
    e.preventDefault();
    const sRoom = sCode.trim().toUpperCase();
    const sName = readName();
    if (!sName) return;
    if (!isRoomCode(sRoom)) return document.getElementById("play-code-input")?.focus();
    void join(sRoom, sName);
  };
  const onCreate = async () => {
    const sName = readName();
    if (!sName) return;
    setBusy(true);
    setProblem(null);
    const auth = { pid: identity.pid, token: identity.token, name: sName };
    const base = options.fair === "real" ? null : (own.base ?? null);
    finish(
      await callPlay({ action: "create", ...auth, kind: "royale", event: options.event, royale: { event: options.event, fair: options.fair, base, n: options.n === 1 ? 1 : options.n === 2 ? 2 : 3 } }),
      sName,
    );
  };

  if (joined) {
    return (
      <RoomPage sTestId="royale">
        <RoyaleRoom
          key={joined.code}
          identity={identity}
          initial={joined}
          onExit={(exitProblem) => {
            setJoined(null);
            setCode("");
            setProblem(exitProblem);
            update({ room: null });
          }}
        />
      </RoomPage>
    );
  }
  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-bg" data-testid="royale">
      <ToolHeader sName="Battle royale" icon={<HeartIcon width="18" height="18" className="text-accent-text" />} onClose={onClose} />
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-4">
        <div className="mx-auto flex min-h-full max-w-xl flex-col gap-4">
          <div>
            <h2 className="text-[26px] leading-tight font-bold tracking-tight text-balance">Last one standing</h2>
            <p className="mt-1.5 text-muted">Everyone solves the same scramble. The slowest loses a heart, and without hearts you are out. For 3 people or more, each on their own phone.</p>
          </div>
          <label className="block">
            <span className="mb-1.5 ml-0.5 block text-sm text-muted">Your name</span>
            <input id="play-name" className={S_FIELD} maxLength={N_NAME_MAX} autoComplete="nickname" placeholder="Name" value={identity.name} onChange={(e) => update({ name: e.target.value })} />
          </label>
          <form className="flex gap-2" onSubmit={onJoin}>
            <input
              id="play-code-input"
              className={`${S_FIELD} flex-1 uppercase placeholder:normal-case`}
              maxLength={4}
              autoCapitalize="characters"
              autoComplete="off"
              placeholder="Room code"
              aria-label="Room code"
              value={sCode}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
            />
            <button type="submit" disabled={bBusy} className="h-12 rounded-xl bg-surface-2 px-5 font-semibold disabled:opacity-60">
              Join
            </button>
          </form>
          {problem && (
            <p className="rounded-lg bg-holding/15 px-3 py-2 text-sm" role="alert" data-testid="play-problem">
              {playProblem(problem, "Battle royale")}
            </p>
          )}
          <section aria-label="Or open your own room" className="flex flex-col gap-3">
              <h3 className="mt-1 text-[19px] font-semibold">Or open your own room</h3>
              <RoyaleOptions options={options} onChange={setPicked} own={own} />
              <RoomSwitch bRow sLabel="Add to my session" bOn={saving.choice.bOn} onChange={(bOn) => saving.change({ ...saving.choice, bOn })} />
            </section>
          <div className="flex-1" />
          <div className="sticky bottom-0 bg-bg pt-2 pb-[max(16px,env(safe-area-inset-bottom))]">
            <button type="button" className={S_BIG_BUTTON} disabled={bBusy || !own.bReady} onClick={() => void onCreate()}>
              Open a room
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
