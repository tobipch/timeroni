"use client";
import { useEffect, useState, type FormEvent } from "react";
import { BattleIcon } from "@/components/Icons";
import { useReportRoom } from "@/components/tools/useReportRoom";
import { RoomPage } from "@/components/tools/RoomParts";
import { ToolHeader } from "@/components/tools/ToolHeader";
import { callBattle, loadBattleIdentity, saveBattleIdentity, type CbCallResult, type CbIdentity } from "@/lib/battle/client";
import type { CbRoomState } from "@/lib/battle/protocol";
import { N_NAME_MAX } from "@/lib/prestige/protocol";
import { BattleRoom } from "./BattleRoom";
import type { RoomProblem } from "@/lib/rooms/client";

function problemText(problem: RoomProblem): string {
  if (problem === "unavailable") return "Cube Battle is not available yet (the server has no database).";
  if (problem === "room") return "This room does not exist (any more).";
  if (problem === "offline") return "No connection. Check your internet and try again.";
  if (problem === "rate") return "Too many requests. Wait a moment.";
  return "Something went wrong. Try again.";
}

function isRoomCode(sCode: string): boolean {
  return /^[A-HJ-NP-Z]{4}$/.test(sCode);
}

/**
 * Cube Battle (Tools, user request, approved prototype): Versus over rooms on the server. Everyone in a
 * room solves the same scramble on their own device; the fastest time wins the round; anyone can switch
 * the event. Lobby (name, create / join with a code), then the room.
 */
export function BattleTool({ sInvite = null, onClose }: { sInvite?: string | null; onClose: () => void }) {
  const [identity, setIdentity] = useState<CbIdentity>(() => loadBattleIdentity());
  // An invite link (/tools?tool=battle&room=ABCD) wins over the last room of this device.
  const [sStartRoom] = useState(() => {
    const sCodeOfInvite = sInvite?.trim().toUpperCase() ?? "";
    return isRoomCode(sCodeOfInvite) ? sCodeOfInvite : identity.room;
  });
  const [joined, setJoined] = useState<CbRoomState | null>(null);
  const [problem, setProblem] = useState<RoomProblem | null>(null);
  const [bBusy, setBusy] = useState(() => Boolean(sStartRoom && identity.name));
  const [sCode, setCode] = useState(sStartRoom ?? "");

  useReportRoom("battle", joined?.code ?? null);

  const update = (patch: Partial<CbIdentity>) => {
    setIdentity((current) => {
      const next = { ...current, ...patch };
      saveBattleIdentity(next);
      return next;
    });
  };

  const finish = (result: CbCallResult, sName: string) => {
    setBusy(false);
    if (!result.bOk) {
      setProblem(result.code);
      if (result.code === "room" || result.code === "auth") update({ room: null });
      return;
    }
    if (result.response.bUnchanged) return;
    update({ room: result.response.state.code, name: sName });
    setJoined(result.response.state);
  };

  // Into the invited room, or back into the last room after a reload (as long as it exists).
  // Without a name yet the code is filled in and the name field waits.
  useEffect(() => {
    const sRoom = sStartRoom;
    const sName = identity.name;
    if (sRoom && !sName) document.getElementById("cb-name")?.focus();
    if (!sRoom || !sName) return;
    let bCancelled = false;
    void callBattle({ action: "join", pid: identity.pid, token: identity.token, code: sRoom, name: sName }).then((result) => {
      if (!bCancelled) finish(result, sName);
    });
    return () => {
      bCancelled = true;
    };
    // Once on open (the identity of this visit).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onSubmit = async (e: FormEvent, bCreate: boolean) => {
    e.preventDefault();
    const sName = identity.name.trim();
    if (!sName) {
      document.getElementById("cb-name")?.focus();
      return;
    }
    const sRoom = sCode.trim().toUpperCase();
    if (!bCreate && !isRoomCode(sRoom)) {
      document.getElementById("cb-code-input")?.focus();
      return;
    }
    setBusy(true);
    setProblem(null);
    const auth = { pid: identity.pid, token: identity.token, name: sName };
    finish(bCreate ? await callBattle({ action: "create", ...auth }) : await callBattle({ action: "join", ...auth, code: sRoom }), sName);
  };

  const onExit = (exitProblem: RoomProblem | null) => {
    setJoined(null);
    setProblem(exitProblem);
    update({ room: null });
  };

  if (joined) {
    return (
      <RoomPage sTestId="battle">
        <BattleRoom key={joined.code} identity={identity} initial={joined} onClose={onClose} onExit={onExit} />
      </RoomPage>
    );
  }
  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-bg" data-testid="battle">
      <ToolHeader sName="Cube Battle" icon={<BattleIcon className="text-accent-text" />} onClose={onClose} />
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+24px)]">
        <div className="mx-auto flex max-w-xl flex-col gap-3">
          <p className="text-muted">
            Battle friends on their own phones. Everyone in the room gets the same scramble and the fastest time wins the round. Or add up your times together, or start a tournament.
          </p>
          <form className="flex flex-col gap-2 rounded-xl bg-surface p-3.5 shadow-sm" onSubmit={(e) => void onSubmit(e, true)}>
            <label htmlFor="cb-name" className="text-sm font-semibold">
              Your name
            </label>
            <input
              id="cb-name"
              className="rounded-lg bg-surface-2 px-3 py-2"
              maxLength={N_NAME_MAX}
              autoComplete="nickname"
              placeholder="e.g. Tobi"
              value={identity.name}
              onChange={(e) => update({ name: e.target.value })}
            />
            <button type="submit" disabled={bBusy} className="rounded-lg bg-accent py-2.5 font-semibold text-white disabled:opacity-60">
              Create room
            </button>
            <label htmlFor="cb-code-input" className="mt-2 text-sm font-semibold">
              Or room code
            </label>
            <div className="flex gap-2">
              <input
                id="cb-code-input"
                className="min-w-0 flex-1 rounded-lg bg-surface-2 px-3 py-2 font-mono tracking-[0.2em] uppercase"
                maxLength={4}
                autoCapitalize="characters"
                autoComplete="off"
                placeholder="ABCD"
                value={sCode}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
              />
              <button type="button" disabled={bBusy} className="rounded-lg bg-surface-2 px-4 font-semibold disabled:opacity-60" onClick={(e) => void onSubmit(e, false)}>
                Join
              </button>
            </div>
            {problem && (
              <p className="rounded-lg bg-holding/15 px-3 py-2 text-sm" role="alert" data-testid="cb-problem">
                {problemText(problem)}
              </p>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}
