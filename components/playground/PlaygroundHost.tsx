"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { getDataStore } from "@/lib/data/client";
import { callPlay, loadPlayIdentity, savePlayIdentity, withRoom, type PlayCallResult, type PlayIdentity, type PlayState } from "@/lib/play/client";
import { getPlayground, getServerPlayground, isRoomFresh, markRoomSeen, setPlayground, subscribePlayground } from "@/lib/play/timerLink";
import { codeSchema, N_NAME_MAX } from "@/lib/prestige/protocol";
import type { RoomProblem } from "@/lib/rooms/client";
import { getAccount, getServerAccount, subscribeAccount } from "@/lib/sync/client";
import { RoomRunner } from "./RoomRunner";
import { StartSheet } from "./StartSheet";
import { roomEvent } from "./useTimerSolves";

const N_RETRY_MS = 5000;

/** The Playground of this device: outside a room its start sheet, inside the room itself. */
export function PlaygroundHost({ sInvite }: { sInvite: string | null }) {
  const { bOpen, elSlot } = useSyncExternalStore(subscribePlayground, getPlayground, getServerPlayground);
  const account = useSyncExternalStore(subscribeAccount, getAccount, getServerAccount);
  const user = account.status === "ready" ? account.user : null;
  const bSignedOut = account.status === "ready" && !account.user;
  const [stored, setStored] = useState<PlayIdentity>(() => loadPlayIdentity("playground"));
  const [sTyped, setTyped] = useState<string | null>(null);
  const identity: PlayIdentity = { ...stored, name: sTyped ?? (stored.name || (user?.name.split(" ")[0] ?? "").slice(0, N_NAME_MAX)) };
  const [joined, setJoined] = useState<PlayState | null>(null);
  const [problem, setProblem] = useState<RoomProblem | null>(null);
  const [bBusy, setBusy] = useState(false);

  const update = (patch: Partial<PlayIdentity>) => {
    const next = { ...loadPlayIdentity("playground"), ...patch };
    savePlayIdentity("playground", next);
    setStored(next);
  };
  /** Out of the room; it stays in the list of the start sheet. */
  const exit = (next: RoomProblem | null) => {
    setJoined(null);
    setProblem(next);
    markRoomSeen(null);
    update({ room: null });
    setPlayground({ bOn: false, bOpen: false });
  };
  const finish = (result: PlayCallResult, sName: string, bNew: boolean) => {
    setBusy(false);
    if (!result.bOk) {
      setProblem(result.code);
      return;
    }
    if (result.response.bUnchanged) return;
    const { state } = result.response;
    setProblem(null);
    update({ room: state.code, name: sName, aRooms: withRoom(loadPlayIdentity("playground").aRooms, state.code) });
    markRoomSeen(Date.now());
    setJoined(state);
    // A new room is empty: the code to invite somebody comes next.
    setPlayground({ bOn: true, bOpen: bNew });
  };
  const auth = { pid: identity.pid, token: identity.token, name: identity.name.trim() };
  const event = () => roomEvent(getDataStore().getSnapshot().activeSession);
  const join = async (sCode: string) => {
    setBusy(true);
    setProblem(null);
    finish(await callPlay({ action: "join", ...auth, code: sCode, event: event() }), auth.name, false);
  };
  const create = async () => {
    setBusy(true);
    setProblem(null);
    finish(await callPlay({ action: "create", ...auth, kind: "playground", event: event() }), auth.name, true);
  };

  // Into the invited room at once when the name is known, or back into the room of a moment ago (quietly, again and
  // again while there is no connection).
  const startedRef = useRef(false);
  const joinRef = useRef(join);
  useEffect(() => {
    joinRef.current = join;
  });
  const bSignedIn = user !== null;
  useEffect(() => {
    if (!bSignedIn || startedRef.current) return;
    startedRef.current = true;
    const sName = stored.name;
    const sCode = sInvite ?? (isRoomFresh(Date.now()) ? stored.room : null);
    if (!sCode || !sName || !codeSchema.safeParse(sCode).success) return;
    // The sheet shows the way in; the answer comes later.
    void joinRef.current(sCode);
  }, [bSignedIn, sInvite, stored.name, stored.room]);
  const sBack = !joined && !bOpen && problem === "offline" ? stored.room : null;
  useEffect(() => {
    if (!sBack || bBusy) return;
    const nTimeout = window.setTimeout(() => void joinRef.current(sBack), N_RETRY_MS);
    return () => window.clearTimeout(nTimeout);
  }, [sBack, bBusy]);

  if (joined) return <RoomRunner key={joined.code} identity={identity} initial={joined} bSignedOut={bSignedOut} bOpen={bOpen} elSlot={elSlot} onExit={exit} />;
  return (
    <StartSheet
      bOpen={bOpen}
      bSignedIn={bSignedIn}
      identity={identity}
      sInvite={sInvite}
      bBusy={bBusy}
      problem={problem}
      onName={setTyped}
      onCreate={() => void create()}
      onJoin={(sCode) => void join(sCode)}
      onClose={() => setPlayground({ bOpen: false })}
    />
  );
}
