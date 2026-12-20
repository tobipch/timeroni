"use client";
import { useEffect, useRef, useState } from "react";
import { PuzzleIcon } from "@/components/PuzzleIcon";
import { RoomTimer, type RoomTimerTexts } from "@/components/tools/RoomTimer";
import type { CbIdentity } from "@/lib/battle/client";
import { lastRoundOf, type RoomProblem } from "@/lib/rooms/client";
import type { CbRoomState } from "@/lib/battle/protocol";
import { isNewTeamBest, N_CB_DNF, ranking, standings, teamStats, teamSum, type CbMode, type CbRound } from "@/lib/battle/rules";
import { loadSaveChoice, sessionsFor, storeSaveChoice, targetSession, type SaveChoice } from "@/lib/battle/saveTimes";
import { getDataStore, useData } from "@/lib/data/client";
import type { Penalty } from "@/lib/timer/time";
import { launchConfetti } from "@/lib/platform/confetti";
import { triggerHaptic } from "@/lib/platform/haptics";
import { generateScramble } from "@/lib/scramble/cubing";
import { A_TIMED_EVENTS, getEvent, type EventId } from "@/lib/scramble/events";
import { usePrecision } from "@/lib/settings/settings";
import { formatAverageMs, formatMs } from "@/lib/timer/time";
import { InviteSheet } from "./InviteSheet";
import { useBattleRoom } from "./useBattleRoom";

interface Props {
  identity: CbIdentity;
  initial: CbRoomState;
  onExit: (problem: RoomProblem | null) => void;
}

const T: RoomTimerTexts = {
  scrambleLoading: "Generating scramble...",
  running: "Tap anywhere to stop",
  tapStart: "Hold, release to start (Space on a keyboard)",
  waitingFor: (sNames) => `Sent. Waiting for ${sNames}...`,
  sent: "Sent.",
  redo: "Redo",
  send: "Send",
  typed: "Enter time",
  typedPh: "Or type a time: 9.52, 952, DNF",
};

/** Other devices send the scramble only if the first player's did not arrive by then. */
const N_SCRAMBLE_BACKUP_MS = 3000;
// More room than before (user request: "too tight"): bigger cards, gaps and type.
const S_CARD = "rounded-2xl bg-surface p-4 shadow-sm";
const S_H2 = "mb-3 text-lg font-bold";
const eventName = (sEvent: string): string => getEvent(sEvent as EventId).name;
const A_COLORS = ["#365deb", "#d93f45", "#1f8a52", "#c45a10", "#7c43b0", "#0b7f94", "#b8327f", "#7f6151"];

function colorOf(sPid: string): string {
  let nHash = 0;
  for (const c of sPid) nHash = (nHash * 31 + c.charCodeAt(0)) >>> 0;
  return A_COLORS[nHash % A_COLORS.length] ?? "#365deb";
}

function Avatar({ sPid, sName }: { sPid: string; sName: string }) {
  return (
    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-extrabold text-white" style={{ background: colorOf(sPid) }} aria-hidden="true">
      {sName.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}

/** The round winner's crown: gold, so it shows on the accent row. */
function GoldCrown() {
  return (
    <svg viewBox="0 0 24 16" className="mx-auto h-4 w-6" aria-label="Winner" role="img">
      <path d="M1.5 4.2 7 9 12 1.5 17 9l5.5-4.8L20.4 15H3.6Z" fill="#ffd84d" stroke="#b78400" strokeWidth="1.2" strokeLinejoin="round" />
    </svg>
  );
}

function RoundCard({ round, sMe, format }: { round: CbRound; sMe: string; format: (nMs: number) => string }) {
  if (round.mode === "team") return <TeamRoundCard round={round} sMe={sMe} format={format} />;
  return (
    <section className={S_CARD} data-testid="cb-result">
      <h2 className={S_H2}>
        Round {round.n} &middot; {eventName(round.event)}
      </h2>
      <ol className="flex flex-col gap-2">
        {ranking(round.entries).map((e) => (
          <li
            key={e.pid}
            className={`grid grid-cols-[28px_32px_minmax(0,1fr)_auto_3.5rem] items-center gap-2.5 rounded-xl px-3 py-2.5 ${e.bWinner ? "bg-accent text-white" : "bg-surface-2"}`}
            data-winner={e.bWinner || undefined}
          >
            <span className="text-center font-mono font-extrabold">{e.bWinner ? <GoldCrown /> : (e.nPlace ?? "-")}</span>
            <Avatar sPid={e.pid} sName={e.name} />
            <span className="truncate font-semibold">
              {e.name}
              {e.pid === sMe && <small className="opacity-75"> (you)</small>}
            </span>
            <span className={`font-mono text-lg font-bold ${e.ms === N_CB_DNF && !e.bWinner ? "text-holding" : ""}`}>{format(e.ms)}</span>
            <span className="text-right font-mono text-[13px] opacity-75">{e.nBehindMs === null ? "" : `+${format(e.nBehindMs)}`}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** A round played together: the sum of everyone's times, then each player's part. */
function TeamRoundCard({ round, sMe, format }: { round: CbRound; sMe: string; format: (nMs: number) => string }) {
  const nSum = teamSum(round.entries);
  const aSorted = [...round.entries].sort((a, b) => (a.ms === N_CB_DNF ? 1 : b.ms === N_CB_DNF ? -1 : a.ms - b.ms));
  return (
    <section className={S_CARD} data-testid="cb-result">
      <h2 className="mb-1 text-lg font-bold">
        Round {round.n} &middot; {eventName(round.event)} &middot; together
      </h2>
      <div className="mb-3 flex items-baseline justify-between gap-3 rounded-xl bg-accent px-4 py-3 text-white">
        <span className="text-sm font-semibold opacity-90">Sum of {round.entries.length}</span>
        <span className="font-mono text-3xl font-black" data-testid="cb-team-sum">
          {format(nSum)}
        </span>
      </div>
      <ol className="flex flex-col gap-2">
        {aSorted.map((e) => (
          <li key={e.pid} className="grid grid-cols-[32px_minmax(0,1fr)_auto] items-center gap-2.5 rounded-xl bg-surface-2 px-3 py-2.5">
            <Avatar sPid={e.pid} sName={e.name} />
            <span className="truncate font-semibold">
              {e.name}
              {e.pid === sMe && <small className="text-muted"> (you)</small>}
            </span>
            <span className={`font-mono text-lg font-bold ${e.ms === N_CB_DNF ? "text-holding" : ""}`}>{format(e.ms)}</span>
          </li>
        ))}
      </ol>
      {nSum === N_CB_DNF && <p className="mt-2 text-sm text-muted">One DNF makes the sum a DNF.</p>}
    </section>
  );
}

/** Switch row (the real checkbox covers it invisibly, as in Settings). */
function Toggle({ sLabel, bOn, onChange }: { sLabel: string; bOn: boolean; onChange: (b: boolean) => void }) {
  return (
    <label className="flex min-h-11 items-center justify-between gap-3">
      <span className="font-semibold">{sLabel}</span>
      <span className="relative inline-flex h-[31px] w-[51px] shrink-0">
        <input type="checkbox" role="switch" className="peer absolute inset-0 z-10 m-0 cursor-pointer opacity-0" checked={bOn} onChange={(e) => onChange(e.target.checked)} />
        <span aria-hidden="true" className="h-full w-full rounded-full bg-muted/40 transition-colors peer-checked:bg-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent" />
        <span aria-hidden="true" className="pointer-events-none absolute top-[2px] left-[2px] h-[27px] w-[27px] rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
      </span>
    </label>
  );
}

const S_NEW = "new";

/**
 * "Add my times to a session" (user request): each own result that reached the room is also saved as a
 * solve (time, penalty, scramble) in a session of the room's event; per device, the session per event.
 */
function SaveTimesCard({ sEvent, choice, onChoice, sStatus }: { sEvent: string; choice: SaveChoice; onChoice: (c: SaveChoice) => void; sStatus: string | null }) {
  const data = useData();
  const aFit = sessionsFor(data.sessions, sEvent);
  const target = targetSession(data.sessions, data.activeSession, sEvent, choice.mSessions[sEvent]);
  const sEventName = eventName(sEvent);
  return (
    <section className={S_CARD} data-testid="cb-save">
      <Toggle sLabel="Add my times to a session" bOn={choice.bOn} onChange={(bOn) => onChoice({ ...choice, bOn })} />
      {choice.bOn && (
        <label className="mt-2 flex items-center justify-between gap-3 text-[15px]">
          <span className="text-muted">{sEventName} session</span>
          <select
            aria-label="Session for my times"
            className="max-w-[60%] rounded-lg bg-surface-2 px-3 py-2"
            value={target?.id ?? S_NEW}
            onChange={(e) => onChoice({ ...choice, mSessions: { ...choice.mSessions, [sEvent]: e.target.value } })}
          >
            {aFit.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
            <option value={S_NEW}>New: Cube Battle {sEventName}</option>
          </select>
        </label>
      )}
      <p className="mt-2 text-[13px] text-muted" role="status" data-testid="cb-save-status">
        {sStatus ?? (choice.bOn ? "Each time you send is saved there too, with its scramble." : "Your times stay in this room only.")}
      </p>
    </section>
  );
}

const A_MODES: readonly { mode: CbMode; sName: string; sHint: string }[] = [
  { mode: "battle", sName: "Battle", sHint: "The fastest time wins the round." },
  { mode: "team", sName: "Together", sHint: "Everyone's times add up to one sum: beat your best sum as a team." },
];

/** A joined Cube Battle room: mode, event chips, the shared scramble and timer, live status, results, table. */
export function BattleRoom({ identity, initial, onExit }: Props) {
  const room = useBattleRoom(identity, initial, onExit);
  const { state } = room;
  const nDp = usePrecision();
  const format = (nMs: number) => (nMs === N_CB_DNF ? "DNF" : formatMs(nMs, nDp));
  const formatAverage = (n: number | null) => (n === null ? "-" : Number.isFinite(n) ? formatAverageMs(n, nDp) : "DNF");
  const bTeam = state.mode === "team";

  const aActive = state.members.filter((m) => m.bActive);
  const aRequired = aActive.filter((m) => m.nSince <= state.nRound);
  const me = state.members.find((m) => m.pid === identity.pid);
  const bMeActive = me?.bActive === true;
  const bRequired = aRequired.some((m) => m.pid === identity.pid);
  const setSubmitted = new Set(state.aSubmitted);
  const aWaitingFor = aRequired.filter((m) => !setSubmitted.has(m.pid) && m.pid !== identity.pid).map((m) => m.name);

  // The open round has no scramble yet: the first active player's device makes one, the others step in later.
  const sendScrambleRef = useRef(room.sendScramble);
  useEffect(() => {
    sendScrambleRef.current = room.sendScramble;
  });
  const bFirst = aActive[0]?.pid === identity.pid;
  const bNeedScramble = state.sScramble === null && bMeActive;
  const { nRound, event } = state;
  useEffect(() => {
    if (!bNeedScramble) return;
    let bCancelled = false;
    const nTimeout = window.setTimeout(
      () => {
        generateScramble(event).then(
          (sScramble) => {
            if (!bCancelled) void sendScrambleRef.current(nRound, event, sScramble);
          },
          (cause: unknown) => {
            // The scramble worker failed: another device (or the next poll) provides it.
            console.warn("Battle scramble failed:", cause);
          },
        );
      },
      bFirst ? 0 : N_SCRAMBLE_BACKUP_MS,
    );
    return () => {
      bCancelled = true;
      window.clearTimeout(nTimeout);
    };
  }, [bNeedScramble, bFirst, nRound, event]);

  // Someone else switched the event or the mode: a short notice.
  const [toast, setToast] = useState<{ nKey: number; sText: string } | null>(null);
  const [nNoticeSeen, setNoticeSeen] = useState(state.notice?.nRound ?? 0);
  if (state.notice && state.notice.nRound > nNoticeSeen) {
    setNoticeSeen(state.notice.nRound);
    if (state.notice.pid !== identity.pid) setToast({ nKey: state.notice.nRound, sText: `${state.notice.name} switched to ${eventName(state.notice.event)}` });
  }
  const [shownMode, setShownMode] = useState(state.mode);
  // The mode this device asked for: its own switch needs no notice.
  const [ownMode, setOwnMode] = useState<CbMode | null>(null);
  if (shownMode !== state.mode) {
    setShownMode(state.mode);
    setOwnMode(null);
    if (ownMode !== state.mode) setToast({ nKey: state.nVersion, sText: state.mode === "team" ? "Now playing together: the sum counts" : "Now battling: the fastest time wins" });
  }
  useEffect(() => {
    if (!toast) return;
    const nTimeout = window.setTimeout(() => setToast(null), 3000);
    return () => window.clearTimeout(nTimeout);
  }, [toast]);

  // A round this device won, or a new best sum together: confetti (not for rounds that were there on entry).
  const nLast = lastRoundOf(state);
  const nLastRef = useRef(nLast);
  const lastRound = state.rounds[state.rounds.length - 1];
  useEffect(() => {
    if (nLast <= nLastRef.current) return;
    nLastRef.current = nLast;
    if (!lastRound) return;
    const bWin = lastRound.mode === "team" ? isNewTeamBest(state.rounds) : ranking(lastRound.entries).some((e) => e.bWinner && e.pid === identity.pid);
    if (bWin) {
      launchConfetti(window.innerWidth / 2, window.innerHeight * 0.5);
      triggerHaptic("success");
    }
  }, [nLast, lastRound, state.rounds, identity.pid]);

  const [askEvent, setAskEvent] = useState<EventId | null>(null);
  const [bInvite, setInvite] = useState(false);
  const switchEvent = async (next: EventId) => {
    setAskEvent(null);
    await room.setEvent(next);
  };
  const switchMode = (next: CbMode) => {
    if (next === state.mode) return;
    setOwnMode(next);
    void room.setMode(next);
  };

  // Own times into a session (per device).
  const [saveChoice, setSaveChoice] = useState<SaveChoice>(() => loadSaveChoice());
  const [sSaveStatus, setSaveStatus] = useState<string | null>(null);
  const changeSaveChoice = (next: SaveChoice) => {
    setSaveChoice(next);
    storeSaveChoice(next);
    setSaveStatus(null);
  };
  const saveTime = async (sEvent: EventId, sScramble: string, result: { nTimeMs: number; penalty: Penalty }) => {
    const store = getDataStore();
    const snap = store.getSnapshot();
    let target = targetSession(snap.sessions, snap.activeSession, sEvent, saveChoice.mSessions[sEvent]);
    if (!target) {
      target = await store.createSession({ name: `Cube Battle ${eventName(sEvent)}`, event: sEvent, type: "standard" });
      if (!target) return setSaveStatus("Could not create the session.");
      changeSaveChoice({ ...saveChoice, mSessions: { ...saveChoice.mSessions, [sEvent]: target.id } });
    }
    const saved = await store.addSolve({ timeMs: result.nTimeMs, penalty: result.penalty, scramble: sScramble }, target.id);
    setSaveStatus(saved?.bSaved ? `Saved to ${target.name}.` : "Not saved yet: it is retried (see the banner).");
  };
  const submit = async (nMs: number, result: { nTimeMs: number; penalty: Penalty }) => {
    const sScramble = state.sScramble;
    const sEvent = state.event;
    const bOk = await room.submit(nMs);
    if (bOk && saveChoice.bOn && sScramble) await saveTime(sEvent, sScramble, result);
    return bOk;
  };

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(state.code);
      triggerHaptic("confirm");
    } catch (cause: unknown) {
      // Clipboard blocked (permissions): the code is on screen anyway.
      console.warn("Copy failed:", cause);
    }
  };
  const leave = async () => {
    await room.leave();
    onExit(null);
  };

  const aPids = aActive.map((m) => m.pid);
  const aTable = standings(state.rounds, aPids, state.event);
  const team = teamStats(state.rounds, aPids, state.event);
  const sProblem = room.problem === "offline" ? "No connection. Retrying..." : room.problem === "rate" ? "Too many requests. Wait a moment." : room.problem ? "Something went wrong. Retrying..." : null;
  const sEventName = eventName(state.event);
  const nameOf = (sPid: string) => aActive.find((a) => a.pid === sPid)?.name ?? "";

  return (
    <div className="flex flex-col gap-5" data-testid="cb-room">
      <section className={`${S_CARD} flex items-center justify-between gap-3`}>
        <button type="button" className="text-left" onClick={() => void copyCode()} aria-label={`Copy room code: ${state.code}`}>
          <span className="block text-[13px] font-medium text-muted">ROOM</span>
          <span className="font-mono text-[32px] leading-none font-black tracking-[0.12em]" data-testid="cb-code">
            {state.code}
          </span>
        </button>
        <div className="flex gap-2">
          <button type="button" className="h-11 rounded-xl bg-accent px-4 font-semibold text-white" onClick={() => setInvite(true)}>
            Invite
          </button>
          <button type="button" className="h-11 rounded-xl bg-surface-2 px-4 font-semibold" onClick={() => void leave()}>
            Leave
          </button>
        </div>
      </section>
      <InviteSheet sCode={state.code} bOpen={bInvite} onClose={() => setInvite(false)} />

      <section className="flex flex-col gap-2">
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-surface p-1 shadow-sm" role="group" aria-label="Mode" data-testid="cb-mode">
          {A_MODES.map((m) => (
            <button
              key={m.mode}
              type="button"
              aria-pressed={state.mode === m.mode}
              disabled={!bMeActive}
              className={`h-10 rounded-lg font-semibold ${state.mode === m.mode ? "bg-accent text-white" : "text-muted"}`}
              onClick={() => switchMode(m.mode)}
            >
              {m.sName}
            </button>
          ))}
        </div>
        <p className="px-1 text-[13px] text-muted">{A_MODES.find((m) => m.mode === state.mode)?.sHint} Anyone can switch, for everyone.</p>
      </section>

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]" role="group" aria-label="Event" data-testid="cb-events">
        {A_TIMED_EVENTS.map((e) => (
          <button
            key={e.id}
            type="button"
            aria-pressed={e.id === state.event}
            disabled={!bMeActive}
            className={`flex h-10 shrink-0 items-center gap-2 rounded-full pr-4 pl-2.5 font-semibold ${e.id === state.event ? "bg-accent text-white" : "bg-surface shadow-sm"}`}
            onClick={() => e.id !== state.event && setAskEvent(e.id)}
          >
            <PuzzleIcon event={e.id} nSize={22} />
            {e.name}
          </button>
        ))}
      </div>
      {askEvent && (
        <div className={`rise-in ${S_CARD} flex flex-wrap items-center gap-3`} data-testid="cb-switch">
          <p className="min-w-[12rem] flex-1">
            Switch everyone to <b>{eventName(askEvent)}</b>? The open round starts over with a new scramble.
          </p>
          <button type="button" className="h-11 rounded-xl bg-accent px-5 font-semibold text-white" onClick={() => void switchEvent(askEvent)}>
            Switch
          </button>
          <button type="button" className="h-11 rounded-xl bg-surface-2 px-5 font-semibold" onClick={() => setAskEvent(null)}>
            Cancel
          </button>
        </div>
      )}

      {sProblem && (
        <p className="rounded-xl bg-holding/15 px-4 py-3 text-sm" role="alert">
          {sProblem}
        </p>
      )}
      {!bMeActive && (
        <section className={S_CARD} data-testid="cb-removed">
          <p>You are no longer in this room.</p>
          <button type="button" className="mt-3 h-11 rounded-xl bg-accent px-5 font-semibold text-white" onClick={() => void room.rejoin()}>
            Join again
          </button>
        </section>
      )}

      {bMeActive && (
        <section className={`${S_CARD} flex flex-col gap-3`}>
          <p className="text-center text-sm font-medium text-muted" data-testid="cb-round">
            Round {state.nRound} &middot; {sEventName} &middot; {bTeam ? "together" : "same scramble for everyone"}
          </p>
          {bRequired ? (
            <RoomTimer
              t={T}
              formatTime={format}
              sTestPrefix="cb"
              sScramble={state.sScramble}
              bCanStart={state.nMyMs === null}
              nMyMs={state.nMyMs}
              aWaitingFor={aWaitingFor}
              nRound={state.nRound}
              onSubmit={submit}
              onActive={room.setPaused}
              onOwnResult={() => undefined}
            />
          ) : (
            <p>You join from the next round.</p>
          )}
        </section>
      )}

      {bMeActive && (
        <section className={S_CARD}>
          <h2 className={S_H2}>Players</h2>
          <ul className="flex flex-col gap-2" aria-label="Players this round" data-testid="cb-players">
            {aActive.map((m) => {
              const bDone = setSubmitted.has(m.pid);
              return (
                <li key={m.pid} className="flex min-h-12 items-center gap-3 rounded-xl bg-surface-2 py-2 pr-2 pl-3">
                  <Avatar sPid={m.pid} sName={m.name} />
                  <span className="min-w-0 flex-1 truncate font-semibold">
                    {m.name}
                    {m.pid === identity.pid && <small className="font-normal text-muted"> (you)</small>}
                  </span>
                  <span className={`rounded-full px-2.5 py-0.5 text-sm font-semibold ${bDone ? "bg-ready/15 text-ready" : "text-muted"}`}>{bDone ? "done" : "solving"}</span>
                  {m.pid === identity.pid ? (
                    <span className="w-9" />
                  ) : (
                    <button type="button" className="grid h-9 w-9 place-items-center rounded-full text-lg text-muted" aria-label={`Remove ${m.name}`} onClick={() => void room.kick(m.pid)}>
                      {"\u00d7"}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {bMeActive && <SaveTimesCard sEvent={state.event} choice={saveChoice} onChoice={changeSaveChoice} sStatus={sSaveStatus} />}

      {lastRound ? (
        <RoundCard round={lastRound} sMe={identity.pid} format={format} />
      ) : (
        <p className={`${S_CARD} text-[15px] text-muted`}>
          {bTeam ? "Everyone solves the same scramble; the sum of all times counts." : "The fastest time wins the round; times show once everyone is done."} Tap Invite to share a link or QR code.
        </p>
      )}

      {bTeam ? (
        <section className={S_CARD} data-testid="cb-team">
          <h2 className={S_H2}>Team &middot; {sEventName}</h2>
          <dl className="grid grid-cols-3 gap-2 text-center">
            {[
              ["Best sum", team.nBest],
              ["Ao5", team.nAo5],
              ["Mean", team.nMean],
            ].map(([sLabel, nValue]) => (
              <div key={String(sLabel)} className="rounded-xl bg-surface-2 px-2 py-3">
                <dt className="text-[13px] text-muted">{sLabel}</dt>
                <dd className="font-mono text-lg font-bold" data-testid={`cb-team-${String(sLabel).toLowerCase().replace(" ", "-")}`}>
                  {formatAverage(nValue as number | null)}
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-[13px] text-muted">
            {team.nRounds} {team.nRounds === 1 ? "round" : "rounds"} together with these {aActive.length} players. A new line-up starts its own numbers.
          </p>
          <h3 className="mt-4 mb-1 text-[15px] font-bold">Players &middot; {sEventName}</h3>
          <table className="w-full text-[15px]">
            <thead>
              <tr className="text-[13px] text-muted">
                <th className="py-2 text-left font-medium">Player</th>
                <th className="px-2 text-right font-medium">Ao5</th>
                <th className="pl-2 text-right font-medium">Mean</th>
              </tr>
            </thead>
            <tbody>
              {aTable.map((row) => (
                <tr key={row.pid} className="border-t border-muted/20">
                  <td className="py-2.5">
                    <span className="flex items-center gap-2.5 font-semibold">
                      <Avatar sPid={row.pid} sName={nameOf(row.pid)} />
                      <span className="truncate">{nameOf(row.pid)}</span>
                    </span>
                  </td>
                  <td className="px-2 text-right font-mono">{formatAverage(row.nAo5)}</td>
                  <td className="pl-2 text-right font-mono">{formatAverage(row.nMean)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : (
        <section className={S_CARD} data-testid="cb-standings">
          <h2 className={S_H2}>Standings</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-[15px]">
              <thead>
                <tr className="text-[13px] text-muted">
                  <th className="py-2 text-left font-medium">Player</th>
                  <th className="px-2 text-right font-medium">Wins</th>
                  <th className="px-2 text-right font-medium">{sEventName}</th>
                  <th className="px-2 text-right font-medium">Ao5</th>
                  <th className="pl-2 text-right font-medium">Mean</th>
                </tr>
              </thead>
              <tbody>
                {aTable.map((row) => (
                  <tr key={row.pid} className="border-t border-muted/20">
                    <td className="py-2.5">
                      <span className="flex items-center gap-2.5 font-semibold">
                        <Avatar sPid={row.pid} sName={nameOf(row.pid)} />
                        <span className="truncate">{nameOf(row.pid)}</span>
                      </span>
                    </td>
                    <td className="px-2 text-right font-mono font-extrabold text-accent-text">{row.nWins}</td>
                    <td className="px-2 text-right font-mono">{row.nEventWins}</td>
                    <td className="px-2 text-right font-mono">{formatAverage(row.nAo5)}</td>
                    <td className="pl-2 text-right font-mono">{formatAverage(row.nMean)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-[13px] text-muted">Wins count over every event; the {sEventName} columns count {sEventName} rounds only.</p>
        </section>
      )}

      {state.rounds.length > 0 && (
        <section className={S_CARD}>
          <h2 className={S_H2}>Rounds</h2>
          <ul className="flex flex-col text-[15px]" data-testid="cb-history">
            {state.rounds
              .slice(-10)
              .reverse()
              .map((r) => {
                const aWinners = ranking(r.entries).filter((e) => e.bWinner);
                const bTogether = r.mode === "team";
                return (
                  <li key={r.n} className="grid grid-cols-[2.4rem_5rem_minmax(0,1fr)_auto] gap-2 border-t border-muted/20 py-2.5 first:border-t-0">
                    <span className="font-mono text-muted">#{r.n}</span>
                    <span className="truncate text-muted">{eventName(r.event)}</span>
                    <span className="truncate">{bTogether ? `Sum of ${r.entries.length}` : aWinners.map((e) => e.name).join(" & ") || "nobody"}</span>
                    <b className="font-mono">{format(bTogether ? teamSum(r.entries) : (aWinners[0]?.ms ?? N_CB_DNF))}</b>
                  </li>
                );
              })}
          </ul>
        </section>
      )}

      {toast && (
        <div
          key={toast.nKey}
          className="rise-in fixed top-[calc(env(safe-area-inset-top)+12px)] left-1/2 z-50 -translate-x-1/2 rounded-full bg-fg px-4 py-2 text-sm font-bold whitespace-nowrap text-bg shadow-lg"
          role="status"
          data-testid="cb-notice"
        >
          {toast.sText}
        </div>
      )}
    </div>
  );
}
