"use client";
import { useEffect, useRef, useState } from "react";
import { PuzzleIcon } from "@/components/PuzzleIcon";
import { RoomTimer, type RoomTimerTexts } from "@/components/tools/RoomTimer";
import type { CbIdentity } from "@/lib/battle/client";
import { lastRoundOf, type RoomProblem } from "@/lib/rooms/client";
import type { CbRoomState } from "@/lib/battle/protocol";
import { N_CB_DNF, ranking, standings, type CbRound } from "@/lib/battle/rules";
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
const S_CARD = "rounded-xl bg-surface p-3.5 shadow-sm";
const eventName = (sEvent: string): string => getEvent(sEvent as EventId).name;
const A_COLORS = ["#365deb", "#d93f45", "#1f8a52", "#c45a10", "#7c43b0", "#0b7f94", "#b8327f", "#7f6151"];

function colorOf(sPid: string): string {
  let nHash = 0;
  for (const c of sPid) nHash = (nHash * 31 + c.charCodeAt(0)) >>> 0;
  return A_COLORS[nHash % A_COLORS.length] ?? "#365deb";
}

function Avatar({ sPid, sName }: { sPid: string; sName: string }) {
  return (
    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-[13px] font-extrabold text-white" style={{ background: colorOf(sPid) }} aria-hidden="true">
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
  return (
    <section className={S_CARD} data-testid="cb-result">
      <h2 className="mb-2 text-[17px] font-bold">
        Round {round.n} &middot; {eventName(round.event)}
      </h2>
      <ol className="flex flex-col gap-1.5">
        {ranking(round.entries).map((e) => (
          <li
            key={e.pid}
            className={`grid grid-cols-[28px_28px_minmax(0,1fr)_auto_3.5rem] items-center gap-2 rounded-lg px-2.5 py-2 ${e.bWinner ? "bg-accent text-white" : "bg-surface-2"}`}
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

/** A joined Cube Battle room: event chips, the shared scramble and timer, live status, results, table. */
export function BattleRoom({ identity, initial, onExit }: Props) {
  const room = useBattleRoom(identity, initial, onExit);
  const { state } = room;
  const nDp = usePrecision();
  const format = (nMs: number) => (nMs === N_CB_DNF ? "DNF" : formatMs(nMs, nDp));
  const formatAverage = (n: number | null) => (n === null ? "-" : Number.isFinite(n) ? formatAverageMs(n, nDp) : "DNF");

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

  // Someone else switched the event: a short notice.
  const [toast, setToast] = useState<{ nKey: number; sText: string } | null>(null);
  const [nNoticeSeen, setNoticeSeen] = useState(state.notice?.nRound ?? 0);
  if (state.notice && state.notice.nRound > nNoticeSeen) {
    setNoticeSeen(state.notice.nRound);
    if (state.notice.pid !== identity.pid) setToast({ nKey: state.notice.nRound, sText: `${state.notice.name} switched to ${eventName(state.notice.event)}` });
  }
  useEffect(() => {
    if (!toast) return;
    const nTimeout = window.setTimeout(() => setToast(null), 3000);
    return () => window.clearTimeout(nTimeout);
  }, [toast]);

  // A round this device won: confetti (not for rounds that were there on entry).
  const nLast = lastRoundOf(state);
  const nLastRef = useRef(nLast);
  const lastRound = state.rounds[state.rounds.length - 1];
  useEffect(() => {
    if (nLast <= nLastRef.current) return;
    nLastRef.current = nLast;
    if (lastRound && ranking(lastRound.entries).some((e) => e.bWinner && e.pid === identity.pid)) {
      launchConfetti(window.innerWidth / 2, window.innerHeight * 0.5);
      triggerHaptic("success");
    }
  }, [nLast, lastRound, identity.pid]);

  const [askEvent, setAskEvent] = useState<EventId | null>(null);
  const [bInvite, setInvite] = useState(false);
  const switchEvent = async (next: EventId) => {
    setAskEvent(null);
    await room.setEvent(next);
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

  const aTable = standings(
    state.rounds,
    aActive.map((m) => m.pid),
    state.event,
  );
  const sProblem = room.problem === "offline" ? "No connection. Retrying..." : room.problem === "rate" ? "Too many requests. Wait a moment." : room.problem ? "Something went wrong. Retrying..." : null;
  const sEventName = eventName(state.event);

  return (
    <div className="flex flex-col gap-3" data-testid="cb-room">
      <div className="flex items-start justify-between gap-2">
        <button type="button" className="text-left" onClick={() => void copyCode()} aria-label={`Copy room code: ${state.code}`}>
          <span className="block text-[13px] text-muted">Room</span>
          <span className="font-mono text-[28px] leading-none font-black tracking-[0.12em]" data-testid="cb-code">
            {state.code}
          </span>
        </button>
        <div className="flex gap-2">
          <button type="button" className="rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-white" onClick={() => setInvite(true)}>
            Invite
          </button>
          <button type="button" className="rounded-lg bg-surface-2 px-3 py-1.5 text-sm font-semibold" onClick={() => void leave()}>
            Leave
          </button>
        </div>
      </div>
      <InviteSheet sCode={state.code} bOpen={bInvite} onClose={() => setInvite(false)} />

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]" role="group" aria-label="Event" data-testid="cb-events">
        {A_TIMED_EVENTS.map((e) => (
          <button
            key={e.id}
            type="button"
            aria-pressed={e.id === state.event}
            disabled={!bMeActive}
            className={`flex shrink-0 items-center gap-1.5 rounded-full py-1.5 pr-3.5 pl-2 text-sm font-semibold ${e.id === state.event ? "bg-accent text-white" : "bg-surface shadow-sm"}`}
            onClick={() => e.id !== state.event && setAskEvent(e.id)}
          >
            <PuzzleIcon event={e.id} nSize={20} />
            {e.name}
          </button>
        ))}
      </div>
      {askEvent && (
        <div className="rise-in flex flex-wrap items-center gap-2 rounded-xl bg-surface p-3 shadow-sm" data-testid="cb-switch">
          <p className="min-w-[12rem] flex-1">
            Switch everyone to <b>{eventName(askEvent)}</b>? The open round starts over with a new scramble.
          </p>
          <button type="button" className="rounded-lg bg-accent px-4 py-2 font-semibold text-white" onClick={() => void switchEvent(askEvent)}>
            Switch
          </button>
          <button type="button" className="rounded-lg bg-surface-2 px-4 py-2 font-semibold" onClick={() => setAskEvent(null)}>
            Cancel
          </button>
        </div>
      )}

      {sProblem && (
        <p className="rounded-lg bg-holding/15 px-3 py-2 text-sm" role="alert">
          {sProblem}
        </p>
      )}
      {!bMeActive && (
        <section className={S_CARD} data-testid="cb-removed">
          <p>You are no longer in this room.</p>
          <button type="button" className="mt-2 rounded-lg bg-accent px-4 py-2 font-semibold text-white" onClick={() => void room.rejoin()}>
            Join again
          </button>
        </section>
      )}

      {bMeActive && (
        <section className={S_CARD}>
          <p className="mb-2 text-center text-[13px] text-muted" data-testid="cb-round">
            Round {state.nRound} &middot; {sEventName} &middot; same scramble for everyone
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
              onSubmit={room.submit}
              onActive={room.setPaused}
              onOwnResult={() => undefined}
            />
          ) : (
            <p>You join from the next round.</p>
          )}
          <ul className="mt-3 flex flex-wrap gap-2" aria-label="Players this round" data-testid="cb-players">
            {aActive.map((m) => {
              const bDone = setSubmitted.has(m.pid);
              return (
                <li key={m.pid} className="flex items-center gap-2 rounded-full bg-surface-2 py-1 pr-1 pl-1 text-sm font-semibold">
                  <Avatar sPid={m.pid} sName={m.name} />
                  <span className="max-w-[9rem] truncate">
                    {m.name}
                    {m.pid === identity.pid && <small className="text-muted"> (you)</small>}
                  </span>
                  <span className={`font-normal ${bDone ? "text-ready" : "text-muted"}`}>{bDone ? "done" : "solving"}</span>
                  {m.pid === identity.pid ? (
                    <span className="w-1" />
                  ) : (
                    <button type="button" className="grid h-6 w-6 place-items-center rounded-full text-muted" aria-label={`Remove ${m.name}`} onClick={() => void room.kick(m.pid)}>
                      {"×"}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {lastRound ? (
        <RoundCard round={lastRound} sMe={identity.pid} format={format} />
      ) : (
        <p className="rounded-xl bg-surface p-3.5 text-[15px] text-muted shadow-sm">The fastest time wins the round; times show once everyone is done. Tap Invite to share a link or QR code.</p>
      )}

      <section className={S_CARD} data-testid="cb-standings">
        <h2 className="mb-1 text-[17px] font-bold">Standings</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-[15px]">
            <thead>
              <tr className="text-[13px] text-muted">
                <th className="py-1.5 text-left font-medium">Player</th>
                <th className="px-1.5 text-right font-medium">Wins</th>
                <th className="px-1.5 text-right font-medium">{sEventName}</th>
                <th className="px-1.5 text-right font-medium">Ao5</th>
                <th className="pl-1.5 text-right font-medium">Mean</th>
              </tr>
            </thead>
            <tbody>
              {aTable.map((row) => {
                const m = aActive.find((a) => a.pid === row.pid);
                return (
                  <tr key={row.pid} className="border-t border-muted/20">
                    <td className="py-2">
                      <span className="flex items-center gap-2 font-semibold">
                        <Avatar sPid={row.pid} sName={m?.name ?? ""} />
                        <span className="truncate">{m?.name}</span>
                      </span>
                    </td>
                    <td className="px-1.5 text-right font-mono font-extrabold text-accent-text">{row.nWins}</td>
                    <td className="px-1.5 text-right font-mono">{row.nEventWins}</td>
                    <td className="px-1.5 text-right font-mono">{formatAverage(row.nAo5)}</td>
                    <td className="pl-1.5 text-right font-mono">{formatAverage(row.nMean)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[13px] text-muted">Wins count over every event; the {sEventName} columns count {sEventName} rounds only.</p>
      </section>

      {state.rounds.length > 0 && (
        <section className={S_CARD}>
          <h2 className="mb-2 text-[17px] font-bold">Rounds</h2>
          <ul className="flex flex-col text-sm" data-testid="cb-history">
            {state.rounds
              .slice(-10)
              .reverse()
              .map((r) => {
                const aWinners = ranking(r.entries).filter((e) => e.bWinner);
                return (
                  <li key={r.n} className="grid grid-cols-[2.2rem_5rem_minmax(0,1fr)_auto] gap-2 border-t border-muted/20 py-1.5">
                    <span className="font-mono text-muted">#{r.n}</span>
                    <span className="truncate text-muted">{eventName(r.event)}</span>
                    <span className="truncate">{aWinners.map((e) => e.name).join(" & ") || "nobody"}</span>
                    <b className="font-mono">{format(aWinners[0]?.ms ?? N_CB_DNF)}</b>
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
