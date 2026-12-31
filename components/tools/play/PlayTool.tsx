"use client";
import { useEffect, useState, type FormEvent } from "react";
import { ChevronRightIcon, HeartIcon, PlaygroundIcon } from "@/components/Icons";
import { RoomPage, RoomSwitch } from "@/components/tools/RoomParts";
import { useSaveToSession } from "@/components/tools/SaveToSession";
import { ToolHeader } from "@/components/tools/ToolHeader";
import { useData } from "@/lib/data/client";
import { callMyRooms, callPlay, loadPlayIdentity, savePlayIdentity, withRoom, type PlayCallResult, type PlayIdentity, type PlayState } from "@/lib/play/client";
import type { MyRoom, RoomKind } from "@/lib/play/protocol";
import { closesText, listNames } from "@/lib/play/texts";
import { codeSchema, N_NAME_MAX } from "@/lib/prestige/protocol";
import type { RoomProblem } from "@/lib/rooms/client";
import { A_TIMED_EVENTS, type EventId } from "@/lib/scramble/events";
import { RoyaleOptions, useOwnBase, type Options } from "./GameOptions";
import { S_BIG_BUTTON, S_FIELD } from "./parts";
import { PlayRoom } from "./PlayRoom";

const M_TEXT: Record<RoomKind, { sName: string; sTitle: string; sIntro: string; sOpen: string }> = {
  playground: {
    sName: "Playground",
    sTitle: "Cube together, each your own thing",
    sIntro: "Solve what you like or just hang out, and race the others when you feel like it. When someone sets a PB, everyone in the room sees it.",
    sOpen: "Open a new room",
  },
  royale: {
    sName: "Battle royale",
    sTitle: "Last one standing",
    sIntro: "Everyone solves the same scramble. The slowest loses a heart, and without hearts you are out. For 3 people or more, each on their own phone.",
    sOpen: "Open a room",
  },
};

function problemText(problem: RoomProblem, sName: string): string {
  if (problem === "unavailable") return `${sName} is not available yet (the server has no database).`;
  if (problem === "room") return "This room does not exist (any more).";
  if (problem === "offline") return "No connection. Check your internet and try again.";
  if (problem === "rate") return "Too many requests. Wait a moment.";
  return "Something went wrong. Try again.";
}

const isRoomCode = (s: string): boolean => codeSchema.safeParse(s).success;
const isTimed = (event: EventId | undefined): event is EventId => A_TIMED_EVENTS.some((e) => e.id === event);

/** The Playgrounds of this device that are still open: who is there, or when they close. */
function MyRooms({ aRooms, bBusy, nNow, onOpen }: { aRooms: readonly MyRoom[]; bBusy: boolean; nNow: number; onOpen: (sCode: string) => void }) {
  if (aRooms.length === 0) return null;
  const nameText = (aNames: readonly string[]) => (aNames.length <= 3 ? `${listNames(aNames)} ${aNames.length === 1 ? "is" : "are"} here` : `${aNames.slice(0, 3).join(", ")} and ${aNames.length - 3} more are here`);
  return (
    <section aria-label="Your rooms">
      <h3 className="mx-1 mb-1.5 text-sm text-muted">Your rooms</h3>
      <ul className="overflow-hidden rounded-[14px] bg-surface shadow-sm" data-testid="play-my-rooms">
        {aRooms.map((r) => (
          <li key={r.code} className="border-t border-muted/20 first:border-t-0">
            <button type="button" disabled={bBusy} className="flex min-h-16 w-full items-center gap-3 px-3.5 py-2.5 text-left disabled:opacity-60" onClick={() => onOpen(r.code)}>
              <span className="min-w-0 flex-1">
                <b className="block font-mono text-[17px] tracking-wider">{r.code}</b>
                <span className={`block truncate text-sm ${r.names.length > 0 ? "text-accent-text" : "text-muted"}`}>{r.names.length > 0 ? nameText(r.names) : `Nobody here${r.nClosesAt === null ? "" : `, ${closesText(r.nClosesAt, nNow)}`}`}</span>
              </span>
              <ChevronRightIcon className="shrink-0 text-muted" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Playground and Battle royale (Tools, user request, approved prototype 2026-12-31): two tools of their own that share
 * rooms, timer and people. Lobby (name, code, own rooms or the game's options), then the room.
 */
export function PlayTool({ kind, sInvite = null, onClose }: { kind: RoomKind; sInvite?: string | null; onClose: () => void }) {
  const text = M_TEXT[kind];
  const [identity, setIdentity] = useState<PlayIdentity>(() => loadPlayIdentity(kind));
  // An invite link (/tools?tool=playground&room=ABCD) wins over the last room of this device.
  const [sStartRoom] = useState(() => {
    const sCodeOfInvite = sInvite?.trim().toUpperCase() ?? "";
    return isRoomCode(sCodeOfInvite) ? sCodeOfInvite : identity.room;
  });
  const [joined, setJoined] = useState<PlayState | null>(null);
  const [problem, setProblem] = useState<RoomProblem | null>(null);
  const [bBusy, setBusy] = useState(() => Boolean(sStartRoom && identity.name));
  const [sCode, setCode] = useState(sStartRoom ?? "");
  const [rooms, setRooms] = useState<{ aRooms: MyRoom[]; nNow: number } | null>(null);

  const { activeSession } = useData();
  const sessionEvent = isTimed(activeSession?.event) ? activeSession.event : "333";
  const [picked, setPicked] = useState<Options | null>(null);
  const options: Options = picked ?? { event: sessionEvent, fair: "month", n: 3 };
  const own = useOwnBase(options.event, options.fair);
  const saving = useSaveToSession("playground");

  const update = (patch: Partial<PlayIdentity>) => {
    setIdentity((current) => {
      const next = { ...current, ...patch };
      savePlayIdentity(kind, next);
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
    update({ room: state.code, name: sName, aRooms: withRoom(loadPlayIdentity(kind).aRooms, state.code) });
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

  const bInRoom = joined !== null;
  useEffect(() => {
    if (kind !== "playground" || bInRoom) return;
    let bCancelled = false;
    void callMyRooms(kind, loadPlayIdentity(kind)).then((aRooms) => {
      if (!bCancelled && aRooms) setRooms({ aRooms, nNow: Date.now() });
    });
    return () => {
      bCancelled = true;
    };
  }, [kind, bInRoom]);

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
      await callPlay(
        kind === "playground"
          ? { action: "create", ...auth, kind, event: sessionEvent }
          : { action: "create", ...auth, kind, event: options.event, royale: { event: options.event, fair: options.fair, base, n: options.n === 1 ? 1 : options.n === 2 ? 2 : 3 } },
      ),
      sName,
    );
  };

  if (joined) {
    return (
      <RoomPage sTestId={kind}>
        <PlayRoom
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
    <div className="fixed inset-0 z-40 flex flex-col bg-bg" data-testid={kind}>
      <ToolHeader sName={text.sName} icon={kind === "royale" ? <HeartIcon width="18" height="18" className="text-accent-text" /> : <PlaygroundIcon className="text-accent-text" />} onClose={onClose} />
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-4">
        <div className="mx-auto flex min-h-full max-w-xl flex-col gap-4">
          <div>
            <h2 className="text-[26px] leading-tight font-bold tracking-tight text-balance">{text.sTitle}</h2>
            <p className="mt-1.5 text-muted">{text.sIntro}</p>
          </div>
          <label className="block">
            <span className="mb-1.5 ml-0.5 block text-sm text-muted">Your name</span>
            <input id="play-name" className={S_FIELD} maxLength={N_NAME_MAX} autoComplete="nickname" placeholder="Name" value={identity.name} onChange={(e) => update({ name: e.target.value })} />
          </label>
          {rooms && kind === "playground" && <MyRooms aRooms={rooms.aRooms} nNow={rooms.nNow} bBusy={bBusy} onOpen={(sRoom) => {
            const sName = readName();
            if (sName) void join(sRoom, sName);
          }} />}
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
              {problemText(problem, text.sName)}
            </p>
          )}
          {kind === "royale" && (
            <section aria-label="Or open your own room" className="flex flex-col gap-3">
              <h3 className="mt-1 text-[19px] font-semibold">Or open your own room</h3>
              <RoyaleOptions options={options} onChange={setPicked} own={own} />
              <RoomSwitch bRow sLabel="Add to my session" bOn={saving.choice.bOn} onChange={(bOn) => saving.change({ ...saving.choice, bOn })} />
            </section>
          )}
          <div className="flex-1" />
          <div className="sticky bottom-0 bg-bg pt-2 pb-[max(16px,env(safe-area-inset-bottom))]">
            <button type="button" className={S_BIG_BUTTON} disabled={bBusy || (kind === "royale" && !own.bReady)} onClick={() => void onCreate()}>
              {text.sOpen}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
