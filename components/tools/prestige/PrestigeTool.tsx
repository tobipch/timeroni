"use client";
import { useEffect, useState, type FormEvent } from "react";
import { CamelIcon } from "@/components/Icons";
import { RoomPage } from "@/components/tools/RoomParts";
import { ToolHeader } from "@/components/tools/ToolHeader";
import { useReportRoom } from "@/components/tools/useReportRoom";
import { callPrestige, loadIdentity, type MpCallResult, saveIdentity, type MpIdentity } from "@/lib/prestige/client";
import { M_MP_TEXTS, type MpLang, type MpTexts } from "@/lib/prestige/i18n";
import { codeSchema, N_NAME_MAX, type MpRoomState } from "@/lib/prestige/protocol";
import { A_TIMED_EVENTS, type EventId } from "@/lib/scramble/events";
import { PrestigeRoom } from "./PrestigeRoom";
import { LangToggle, Rules } from "./parts";
import type { RoomProblem } from "@/lib/rooms/client";

function problemText(t: MpTexts, problem: RoomProblem): string {
  if (problem === "unavailable") return t.unavailable;
  if (problem === "room") return t.noRoom;
  if (problem === "offline") return t.offline;
  if (problem === "rate") return t.tooMany;
  return t.failed;
}

/**
 * Manchester Prestige (Tools, user request, approved prototype v3): a multiplayer game over rooms on the
 * server. Lobby (name, create / join with a code, language), then the room.
 */
export function PrestigeTool({ sInvite = null, onClose }: { sInvite?: string | null; onClose: () => void }) {
  const [identity, setIdentity] = useState<MpIdentity>(() => loadIdentity());
  // An invitation (/tools?tool=prestige&room=ABCD) wins over the last room of this device.
  const [sStartRoom] = useState(() => {
    const sCodeOfInvite = sInvite?.trim().toUpperCase() ?? "";
    return codeSchema.safeParse(sCodeOfInvite).success ? sCodeOfInvite : identity.room;
  });
  const [joined, setJoined] = useState<MpRoomState | null>(null);
  const [problem, setProblem] = useState<RoomProblem | null>(null);
  // Busy at once when the last room is joined again on open.
  const [bBusy, setBusy] = useState(() => Boolean(sStartRoom && identity.name));
  const [sCode, setCode] = useState(sStartRoom ?? "");
  const t = M_MP_TEXTS[identity.lang];

  useReportRoom("prestige", joined?.code ?? null);

  const update = (patch: Partial<MpIdentity>) => {
    setIdentity((current) => {
      const next = { ...current, ...patch };
      saveIdentity(next);
      return next;
    });
  };

  const finish = (result: MpCallResult, sName: string) => {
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

  const enter = async (bCreate: boolean, sRoom: string, sName: string) => {
    setBusy(true);
    setProblem(null);
    const auth = { pid: identity.pid, token: identity.token };
    finish(bCreate ? await callPrestige({ action: "create", ...auth, name: sName, event: identity.event }) : await callPrestige({ action: "join", ...auth, code: sRoom, name: sName }), sName);
  };

  // Into the invited room, or back into the last room after a reload (as long as it exists and this device still has its place).
  useEffect(() => {
    const sRoom = sStartRoom;
    const sName = identity.name;
    if (!sRoom || !sName) return;
    let bCancelled = false;
    void callPrestige({ action: "join", pid: identity.pid, token: identity.token, code: sRoom, name: sName }).then((result) => {
      if (!bCancelled) finish(result, sName);
    });
    return () => {
      bCancelled = true;
    };
    // Once on open (the identity of this visit).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onSubmit = (e: FormEvent, bCreate: boolean) => {
    e.preventDefault();
    const sName = identity.name.trim();
    if (!sName) {
      document.getElementById("mp-name")?.focus();
      return;
    }
    const sRoom = sCode.trim().toUpperCase();
    if (!bCreate && !/^[A-HJ-NP-Z]{4}$/.test(sRoom)) {
      document.getElementById("mp-code")?.focus();
      return;
    }
    void enter(bCreate, sRoom, sName);
  };

  const onExit = (exitProblem: RoomProblem | null) => {
    setJoined(null);
    setProblem(exitProblem);
    update({ room: null });
  };
  const setLang = (lang: MpLang) => update({ lang });

  if (joined) {
    return (
      <RoomPage sTestId="prestige" sLang={identity.lang === "de" ? "gsw" : "en"}>
        <PrestigeRoom key={joined.code} identity={identity} initial={joined} t={t} lang={identity.lang} onLang={setLang} onIdentity={update} onClose={onClose} onExit={onExit} />
      </RoomPage>
    );
  }
  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-bg" lang={identity.lang === "de" ? "gsw" : "en"} data-testid="prestige">
      <ToolHeader sName="Manchester Prestige" icon={<CamelIcon className="text-accent-text" />} onClose={onClose} />
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+24px)]">
        <div className="mx-auto flex max-w-xl flex-col gap-3">
          <div className="flex justify-end">
            <LangToggle lang={identity.lang} onLang={setLang} />
          </div>
          <p className="text-muted">{t.intro}</p>
          <form className="flex flex-col gap-2 rounded-xl bg-surface p-3.5 shadow-sm" onSubmit={(e) => onSubmit(e, true)}>
            <label htmlFor="mp-name" className="text-sm font-semibold">
              {t.name}
            </label>
            <input
              id="mp-name"
              className="rounded-lg bg-surface-2 px-3 py-2"
              maxLength={N_NAME_MAX}
              autoComplete="nickname"
              placeholder={t.namePh}
              value={identity.name}
              onChange={(e) => update({ name: e.target.value })}
            />
            <label htmlFor="mp-event" className="mt-2 text-sm font-semibold">
              {t.eventNew}
            </label>
            <select id="mp-event" className="h-10 rounded-lg bg-surface-2 px-3 font-semibold" value={identity.event} onChange={(e) => update({ event: e.target.value as EventId })}>
              {A_TIMED_EVENTS.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
            <button type="submit" disabled={bBusy} className="rounded-lg bg-accent py-2.5 font-semibold text-white disabled:opacity-60">
              {t.create}
            </button>
            <label htmlFor="mp-code" className="mt-2 text-sm font-semibold">
              {t.orCode}
            </label>
            <div className="flex gap-2">
              <input
                id="mp-code"
                className="min-w-0 flex-1 rounded-lg bg-surface-2 px-3 py-2 font-mono tracking-[0.2em] uppercase"
                maxLength={4}
                autoCapitalize="characters"
                autoComplete="off"
                placeholder="ABCD"
                value={sCode}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
              />
              <button type="button" disabled={bBusy} className="rounded-lg bg-surface-2 px-4 font-semibold disabled:opacity-60" onClick={(e) => onSubmit(e, false)}>
                {t.join}
              </button>
            </div>
            {problem && (
              <p className="rounded-lg bg-holding/15 px-3 py-2 text-sm" role="alert" data-testid="mp-problem">
                {problemText(t, problem)}
              </p>
            )}
          </form>
          <Rules t={t} />
        </div>
      </div>
    </div>
  );
}
