"use client";
import { useEffect, useRef, useState } from "react";
import { ChevronDownIcon, ChevronRightIcon } from "@/components/Icons";
import { Modal } from "@/components/Modal";
import { PuzzleIcon } from "@/components/PuzzleIcon";
import { PlayerList, RoomBar, RoomSwitch, S_DANGER, S_PRIMARY, S_ROOM_CARD, S_ROOM_COLUMN, S_SHEET_CARD, Segmented } from "@/components/tools/RoomParts";
import { RoomTimer, type RoomTimerTexts } from "@/components/tools/RoomTimer";
import type { CbIdentity } from "@/lib/battle/client";
import { lastRoundOf, type RoomProblem } from "@/lib/rooms/client";
import type { CbRoomState } from "@/lib/battle/protocol";
import { isNewTeamBest, N_CB_DNF, ranking, standings, teamStats, teamSum, type CbMode, type CbRound } from "@/lib/battle/rules";
import { loadSaveChoice, recentAverageMs, sessionsFor, storeSaveChoice, targetSession, type SaveChoice } from "@/lib/battle/saveTimes";
import { championOf } from "@/lib/battle/tournament";
import { getDataStore, useData } from "@/lib/data/client";
import type { Penalty } from "@/lib/timer/time";
import { launchConfetti } from "@/lib/platform/confetti";
import { triggerHaptic } from "@/lib/platform/haptics";
import { generateScramble } from "@/lib/scramble/cubing";
import { A_TIMED_EVENTS, getEvent, type EventId } from "@/lib/scramble/events";
import { usePrecision } from "@/lib/settings/settings";
import { formatAverageMs, formatMs } from "@/lib/timer/time";
import { InviteSheet } from "./InviteSheet";
import { CupMatch, CupOverview, CupSetup } from "./Tournament";
import { N_SCRAMBLE_BACKUP_MS, useBattleRoom } from "./useBattleRoom";

interface Props {
  identity: CbIdentity;
  initial: CbRoomState;
  /** Back to the tools list; the place in the room stays. */
  onClose: () => void;
  onExit: (problem: RoomProblem | null) => void;
}

const T: RoomTimerTexts = {
  scrambleLoading: "Generating scramble...",
  running: "Tap anywhere to stop",
  tapStart: "Hold and release to start",
  waitingFor: (sNames) => `Waiting for ${sNames}...`,
  sent: "Sent.",
  redo: "Redo",
  send: "Send",
  typed: "Enter time",
  typedPh: "9.52, 952 or DNF",
  typedOff: "Back to the timer",
};

const eventName = (sEvent: string): string => getEvent(sEvent as EventId).name;
const A_COLORS = ["#365deb", "#d93f45", "#1f8a52", "#c45a10", "#7c43b0", "#0b7f94", "#b8327f", "#7f6151"];

function colorOf(sPid: string): string {
  let nHash = 0;
  for (const c of sPid) nHash = (nHash * 31 + c.charCodeAt(0)) >>> 0;
  return A_COLORS[nHash % A_COLORS.length] ?? "#365deb";
}

const N_EARLIER_MAX = 10;

/** The notice when a round closes: "Anna won round 3 - 9.814", or the team's sum. */
function roundText(round: CbRound, format: (nMs: number) => string): string {
  if (round.mode === "team") return `Round ${round.n}: sum ${format(teamSum(round.entries))}`;
  const aWinners = ranking(round.entries).filter((e) => e.bWinner);
  return aWinners[0] ? `${aWinners.map((e) => e.name).join(" & ")} won round ${round.n} \u00b7 ${format(aWinners[0].ms)}` : `Round ${round.n}: nobody won`;
}

const M_MODE_NOTICE: Record<CbMode, string> = {
  battle: "Now battling: the fastest time wins",
  team: "Now playing together: the sum counts",
  cup: "Now a tournament: win your match to go on",
};

type SheetId = "event" | "results" | "menu";
type Format = (nMs: number) => string;

const M_STEP = ["h-16 bg-accent text-white", "h-11 bg-accent/25", "h-[30px] bg-muted/20"] as const;

/** The round's first three on steps (second, first, third), everyone else in a list below. */
function Podium({ round, format }: { round: CbRound; format: Format }) {
  const aPlaced = ranking(round.entries);
  const aTop = aPlaced.slice(0, 3);
  return (
    <section className={`${S_SHEET_CARD} pb-0`} data-testid="cb-result">
      <h3 className="mb-1 font-bold">
        Round {round.n} &middot; {eventName(round.event)}
      </h3>
      <ol className="grid grid-cols-3 items-end gap-2">
        {aTop.map((e, i) => (
          <li key={e.pid} className={`flex min-w-0 flex-col items-center ${["order-2", "order-1", "order-3"][i] ?? ""}`} data-winner={e.bWinner || undefined}>
            <b className="max-w-full truncate text-[15px]">{e.name}</b>
            <span className={`font-mono text-[15px] ${e.ms === N_CB_DNF ? "text-muted" : ""}`}>{format(e.ms)}</span>
            {e.nBehindMs !== null && <span className="font-mono text-[13px] text-muted">+{format(e.nBehindMs)}</span>}
            <span className={`mt-1 grid w-full place-items-center rounded-t-xl text-xl font-black ${M_STEP[i] ?? ""}`}>{e.nPlace ?? "\u2013"}</span>
          </li>
        ))}
      </ol>
      {aPlaced.length > 3 && (
        <ol className="border-t border-muted/20 py-1.5">
          {aPlaced.slice(3).map((e) => (
            <li key={e.pid} className="flex items-baseline gap-3 py-1 text-[15px]">
              <span className="w-5 font-mono text-muted">{e.nPlace ?? "\u2013"}</span>
              <span className="min-w-0 flex-1 truncate font-semibold">{e.name}</span>
              {e.nBehindMs !== null && <span className="font-mono text-[13px] text-muted">+{format(e.nBehindMs)}</span>}
              <span className="font-mono">{format(e.ms)}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/** A round played together: the sum of everyone's times, then each player's part. */
function TeamRound({ round, format }: { round: CbRound; format: Format }) {
  const nSum = teamSum(round.entries);
  const aSorted = [...round.entries].sort((a, b) => (a.ms === N_CB_DNF ? 1 : b.ms === N_CB_DNF ? -1 : a.ms - b.ms));
  return (
    <section className={S_SHEET_CARD} data-testid="cb-result">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="font-bold">
          Round {round.n} &middot; {eventName(round.event)} &middot; together
        </h3>
        <b className="font-mono text-[26px]" data-testid="cb-team-sum">
          {format(nSum)}
        </b>
      </div>
      <ul>
        {aSorted.map((e) => (
          <li key={e.pid} className="flex justify-between gap-3 border-t border-muted/20 py-1.5 text-[15px]">
            <span className="truncate font-semibold">{e.name}</span>
            <span className="font-mono">{format(e.ms)}</span>
          </li>
        ))}
      </ul>
      {nSum === N_CB_DNF && <p className="pb-1 text-[13px] text-muted">One DNF makes the sum a DNF.</p>}
    </section>
  );
}

const S_NEW = "new";

/** Which session "Add to my session" saves this event's times to (per device and event). */
function SessionPicker({ sEvent, choice, onChoice }: { sEvent: string; choice: SaveChoice; onChoice: (c: SaveChoice) => void }) {
  const data = useData();
  const target = targetSession(data.sessions, data.activeSession, sEvent, choice.mSessions[sEvent]);
  const sEventName = eventName(sEvent);
  return (
    <label className="flex min-h-14 items-center justify-between gap-3 rounded-2xl bg-surface-2 px-4 text-base">
      <span className="shrink-0">Save {sEventName} times to</span>
      <select
        aria-label="Session for my times"
        className="h-11 min-w-0 rounded-lg bg-transparent text-right font-bold"
        value={target?.id ?? S_NEW}
        onChange={(e) => onChoice({ ...choice, mSessions: { ...choice.mSessions, [sEvent]: e.target.value } })}
      >
        {sessionsFor(data.sessions, sEvent).map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
        <option value={S_NEW}>New: Cube Battle {sEventName}</option>
      </select>
    </label>
  );
}

/** Pick the event for everyone; the round starts over, so it takes a second tap. */
function EventSheet({ sEvent, onSwitch }: { sEvent: string; onSwitch: (event: EventId) => void }) {
  const [picked, setPicked] = useState<EventId | null>(null);
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2" role="group" aria-label="Event" data-testid="cb-events">
        {A_TIMED_EVENTS.map((e) => {
          const bOn = e.id === (picked ?? sEvent);
          return (
            <button key={e.id} type="button" aria-pressed={bOn} className={`flex h-12 min-w-0 items-center gap-2.5 rounded-[14px] px-3 font-semibold ${bOn ? "bg-fg text-bg" : "bg-surface-2"}`} onClick={() => setPicked(e.id === sEvent ? null : e.id)}>
              <PuzzleIcon event={e.id} nSize={22} />
              <span className="truncate">{e.name}</span>
            </button>
          );
        })}
      </div>
      <div className="sticky bottom-0 -mx-4 bg-surface px-4 pt-2">
        <p className="mb-2 text-center text-sm text-muted">{picked ? "The open round starts over with a new scramble." : "Anyone can switch the event, for everyone."}</p>
        <button type="button" className={S_PRIMARY} disabled={!picked} onClick={() => picked && onSwitch(picked)}>
          {picked ? `Switch everyone to ${eventName(picked)}` : "Pick an event"}
        </button>
      </div>
    </div>
  );
}

/**
 * A joined Cube Battle room on one screen (approved prototype): event and mode, the players as compact
 * tiles, the shared scramble and timer; results, events and the rest are bottom sheets.
 */
export function BattleRoom({ identity, initial, onClose, onExit }: Props) {
  const room = useBattleRoom(identity, initial, onExit);
  const { state } = room;
  const nDp = usePrecision();
  const format: Format = (nMs) => (nMs === N_CB_DNF ? "DNF" : formatMs(nMs, nDp));
  const formatAverage = (n: number | null) => (n === null ? "-" : Number.isFinite(n) ? formatAverageMs(n, nDp) : "DNF");
  const bTeam = state.mode === "team";
  const bCup = state.mode === "cup";
  const { cup } = state;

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
  const bNeedScramble = state.sScramble === null && bMeActive && !bCup;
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
    if (ownMode !== state.mode) setToast({ nKey: state.nVersion, sText: M_MODE_NOTICE[state.mode] });
  }
  useEffect(() => {
    if (!toast) return;
    const nTimeout = window.setTimeout(() => setToast(null), 3000);
    return () => window.clearTimeout(nTimeout);
  }, [toast]);

  // A round closed: who won it (the standings sheet has the rest). Not for rounds that were there on entry.
  const nLast = lastRoundOf(state);
  const lastRound = state.rounds[state.rounds.length - 1];
  const [nToldRound, setToldRound] = useState(nLast);
  if (nLast > nToldRound) {
    setToldRound(nLast);
    if (lastRound) setToast({ nKey: -nLast, sText: roundText(lastRound, format) });
  }

  // A round this device won, or a new best sum together: confetti (not for rounds that were there on entry).
  const nLastRef = useRef(nLast);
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

  const [bInvite, setInvite] = useState(false);
  // One bottom sheet; the last one stays rendered while it slides out.
  const [sheet, setOpenSheet] = useState<SheetId | null>(null);
  const [shown, setShown] = useState<SheetId>("menu");
  const setSheet = (next: SheetId | null) => {
    setOpenSheet(next);
    if (next) setShown(next);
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

  // Tournament: the own match open on this device, and the own average for the draw.
  const [cupMatch, setCupMatch] = useState<{ nId: number; nRound: number; nIndex: number } | null>(null);
  const bInMatch = bCup && bMeActive && cup !== null && cupMatch?.nId === cup.nId;
  const { sessions, activeSession } = useData();
  const mySession = targetSession(sessions, activeSession, event, saveChoice.mSessions[event]);
  const sMySessionId = mySession?.id;
  const sendAverageRef = useRef(room.sendAverage);
  useEffect(() => {
    sendAverageRef.current = room.sendAverage;
  });
  const bDraw = bCup && cup === null && bMeActive;
  useEffect(() => {
    if (!bDraw || !sMySessionId) return;
    let bCancelled = false;
    getDataStore()
      .getSessionSolves(sMySessionId)
      .then((aSolves) => {
        const nMs = recentAverageMs(aSolves, event);
        if (!bCancelled && nMs !== null) void sendAverageRef.current(event, nMs);
      })
      .catch((cause: unknown) => getDataStore().logError("Cube Battle average", String(cause)));
    return () => {
      bCancelled = true;
    };
  }, [bDraw, sMySessionId, event]);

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
  const mWins = new Map(aTable.map((row) => [row.pid, row.nWins]));
  const nMaxWins = Math.max(0, ...mWins.values());
  const mLast = new Map((lastRound?.entries ?? []).map((e) => [e.pid, e.ms]));
  const n = aActive.length;
  const [sTile, sName, sSub] = n <= 4 ? ["h-16", "text-[15px]", "text-[17px]"] : n <= 8 ? ["h-14", "text-sm", "text-[15px]"] : ["h-[42px]", "text-[13px]", "text-[13px]"];
  const bAo5 = aTable.some((row) => row.nAo5 !== null);
  const sLastText = !lastRound ? null : lastRound.mode === "team" ? format(teamSum(lastRound.entries)) : null;
  const M_TITLE: Record<SheetId, string> = { event: "Event", results: bTeam ? "Team results" : "Standings", menu: `Room ${state.code}` };
  const S_TH = "pb-1 text-right text-xs font-medium text-muted";

  const eventButton = (
    <button
      type="button"
      disabled={!bMeActive}
      className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-surface px-3 text-[15px] font-extrabold shadow-sm"
      aria-label={`Event: ${sEventName}`}
      onClick={() => setSheet("event")}
      data-testid="cb-event"
    >
      <span className="max-w-[7.5rem] truncate">{sEventName}</span>
      <ChevronDownIcon />
    </button>
  );
  const saveSwitch = <RoomSwitch sLabel="Add to my session" bOn={saveChoice.bOn} onChange={(bOn) => changeSaveChoice({ ...saveChoice, bOn })} />;
  const saveNote = sSaveStatus && (
    <p role="status" data-testid="cb-save-status">
      {sSaveStatus}
    </p>
  );
  const problemLine = sProblem && (
    <p className="rounded-xl bg-holding/15 px-4 py-3 text-sm" role="alert">
      {sProblem}
    </p>
  );

  if (bInMatch) {
    // A match has the whole screen; the room's bar and mode wait behind "Bracket".
    return (
      <div className={S_ROOM_COLUMN} data-testid="cb-room">
        {problemLine}
        <CupMatch
          key={`${cupMatch.nId}-${cupMatch.nRound}-${cupMatch.nIndex}`}
          room={room}
          cup={cup}
          nRound={cupMatch.nRound}
          nIndex={cupMatch.nIndex}
          sPid={identity.pid}
          t={T}
          format={format}
          footer={saveSwitch}
          note={saveNote}
          onSaveTime={async (sEvent, sScramble, result) => {
            if (saveChoice.bOn) await saveTime(sEvent, sScramble, result);
          }}
          onActive={room.setPaused}
          onBack={() => setCupMatch(null)}
        />
      </div>
    );
  }

  return (
    <div className={S_ROOM_COLUMN} data-testid="cb-room">
      <RoomBar sCode={state.code} sRoom="Room" sCodeLabel="Copy the code" sCloseLabel="Back to the tools" sMenuLabel="Room menu" sTestId="cb-code" onCode={() => void copyCode()} onClose={onClose} onMenu={() => setSheet("menu")}>
        <button type="button" className="h-11 rounded-[14px] bg-accent px-4 font-bold text-white" onClick={() => setInvite(true)}>
          Invite
        </button>
      </RoomBar>
      <InviteSheet sCode={state.code} bOpen={bInvite} onClose={() => setInvite(false)} />

      {/* A running tournament needs no mode switch (nobody should end it by a wrong tap): see the room menu. */}
      {!(bCup && cup) && (
        <div className="flex shrink-0">
          <Segmented
            sLabel="Mode"
            sTestId="cb-mode"
            bDisabled={!bMeActive}
            aOptions={[
              ["battle", "Battle"],
              ["team", "Together"],
              ["cup", "Tournament"],
            ]}
            value={state.mode}
            onPick={switchMode}
          />
        </div>
      )}

      {problemLine}
      {!bMeActive && (
        <section className={S_ROOM_CARD} data-testid="cb-removed">
          <p className="mb-3">You are no longer in this room.</p>
          <button type="button" className={S_PRIMARY} onClick={() => void room.rejoin()}>
            Join again
          </button>
        </section>
      )}

      {bCup && cup && (
        <CupOverview
          key={cup.nId}
          cup={cup}
          sPid={identity.pid}
          sEventName={eventName(cup.event)}
          onMatch={(nCupRound, nIndex) => setCupMatch({ nId: cup.nId, nRound: nCupRound, nIndex })}
          onNew={() => void room.endCup(cup.nId)}
        />
      )}
      {bCup && !cup && bMeActive && (
        <CupSetup eventButton={eventButton} state={state} sPid={identity.pid} format={format} onStart={room.startCup} />
      )}

      {!bCup && <section className="flex shrink-0 flex-col gap-1.5" aria-label="Players this round">
        <div className="flex h-10 items-center gap-2.5 text-sm whitespace-nowrap">
          {eventButton}
          <span className="min-w-0 flex-1 truncate text-muted" data-testid="cb-round">
            <b className="text-fg">Round {state.nRound}</b> &middot; {aRequired.filter((m) => setSubmitted.has(m.pid)).length} of {aRequired.length} done
            {bTeam && sLastText !== null && (
              <>
                {" "}
                &middot; last sum <b className="font-mono text-fg">{sLastText}</b>
              </>
            )}
          </span>
          <button type="button" className="-my-1.5 flex h-11 items-center gap-0.5 font-bold text-accent-text" onClick={() => setSheet("results")}>
            {bTeam ? "Results" : "Standings"}
            <ChevronRightIcon />
          </button>
        </div>
        <ul className={`grid max-h-[142px] gap-1.5 overflow-y-auto p-0.5 ${n > 4 ? "grid-cols-4" : ""}`} style={n > 4 ? undefined : { gridTemplateColumns: `repeat(${Math.max(1, n)}, minmax(0, 1fr))` }} data-testid="cb-players">
          {aActive.map((m) => {
            const bMe = m.pid === identity.pid;
            const bDone = setSubmitted.has(m.pid);
            const bNext = m.nSince > state.nRound;
            const nLastMs = mLast.get(m.pid);
            const nWins = mWins.get(m.pid) ?? 0;
            return (
              <li key={m.pid} className={`relative flex min-w-0 flex-col justify-center overflow-hidden rounded-[14px] pr-2 pl-3.5 leading-tight ${sTile} ${bDone ? "bg-ready/20" : "bg-surface shadow-sm"} ${bMe ? "outline-2 outline-accent" : ""}`}>
                <i className="absolute inset-y-0 left-0 w-[5px]" style={{ background: colorOf(m.pid) }} aria-hidden="true" />
                <span className={`flex items-center gap-1 font-extrabold ${sName}`}>
                  <span className="min-w-0 flex-1 truncate">{m.name}</span>
                  {!bTeam && (
                    <span className={`rounded-md px-1 text-xs ${nWins > 0 && nWins === nMaxWins ? "bg-[#ffd84d] text-[#4a3600]" : "text-muted"}`} role="img" aria-label={`${nWins} ${nWins === 1 ? "win" : "wins"}`}>
                      {nWins}
                    </span>
                  )}
                </span>
                {/* Others' times are secret until the round closes: until someone is done, the tile keeps their last one. */}
                <span className={`truncate font-mono font-bold ${sSub} ${bDone ? "" : "text-muted"}`}>
                  {bDone ? bMe && state.nMyMs !== null ? format(state.nMyMs) : "done" : bNext ? "next" : nLastMs === undefined ? "solving" : format(nLastMs)}
                </span>
                {(bDone ? bMe : nLastMs !== undefined) && <span className="sr-only">{bDone ? "done" : "last round, solving"}</span>}
              </li>
            );
          })}
        </ul>
      </section>}

      {bMeActive && !bCup && (
        <section className="flex min-h-[290px] flex-1 flex-col rounded-[26px] bg-surface p-3.5 shadow-sm">
          {bRequired ? (
            <RoomTimer
              t={T}
              formatTime={format}
              sTestPrefix="cb"
              sScramble={state.sScramble}
              sPuzzle={getEvent(state.event).puzzle}
              bCanStart={state.nMyMs === null}
              bBlocked={sheet !== null || bInvite}
              nMyMs={state.nMyMs}
              aWaitingFor={aWaitingFor}
              nRound={state.nRound}
              onSubmit={submit}
              onActive={room.setPaused}
              onOwnResult={() => undefined}
              footer={saveSwitch}
              note={saveNote}
            />
          ) : (
            <p className="m-auto">You join from the next round.</p>
          )}
        </section>
      )}

      <Modal sTitle={M_TITLE[shown]} bOpen={sheet !== null} onClose={() => setSheet(null)} bSheet>
        {/* Fresh on every opening: nothing picked yet. */}
        {shown === "event" && sheet === "event" && (
          <EventSheet
            sEvent={state.event}
            onSwitch={(next) => {
              setSheet(null);
              void room.setEvent(next);
            }}
          />
        )}
        {shown === "results" && (
          <div className="flex flex-col gap-2.5">
            {lastRound ? (
              lastRound.mode === "team" ? (
                <TeamRound round={lastRound} format={format} />
              ) : (
                <Podium round={lastRound} format={format} />
              )
            ) : (
              <p className={`${S_SHEET_CARD} text-[15px]`}>{bTeam ? "Everyone solves the same scramble; the sum of all times counts." : "The fastest time wins the round; times show once everyone is done."}</p>
            )}
            {bTeam && (
              <dl className={`${S_SHEET_CARD} grid grid-cols-3 text-center`} data-testid="cb-team">
                {(
                  [
                    ["Best sum", team.nBest],
                    ["Ao5", team.nAo5],
                    ["Mean", team.nMean],
                  ] as const
                ).map(([sLabel, nValue]) => (
                  <div key={sLabel} className="flex flex-col-reverse">
                    <dt className="text-[13px] text-muted">{sLabel}</dt>
                    <dd className="font-mono text-xl font-bold" data-testid={`cb-team-${sLabel.toLowerCase().replace(" ", "-")}`}>
                      {formatAverage(nValue)}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
            <section className={S_SHEET_CARD} data-testid={bTeam ? "cb-team-players" : "cb-standings"}>
              <table className="w-full text-[15px]">
                <thead>
                  <tr>
                    <th className={`${S_TH} !text-left`}>Player</th>
                    {!bTeam && <th className={S_TH}>Wins</th>}
                    {bAo5 && <th className={S_TH}>Ao5</th>}
                    <th className={S_TH}>Mean</th>
                  </tr>
                </thead>
                <tbody>
                  {aTable.map((row) => (
                    <tr key={row.pid} className="border-t border-muted/20">
                      <td className="max-w-0 truncate py-1.5 font-bold" style={{ width: "40%" }}>
                        {nameOf(row.pid)}
                      </td>
                      {!bTeam && <td className="text-right font-mono font-black text-accent-text">{row.nWins}</td>}
                      {bAo5 && <td className="text-right font-mono">{formatAverage(row.nAo5)}</td>}
                      <td className="text-right font-mono">{formatAverage(row.nMean)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-1.5 text-[13px] text-muted">
                {bTeam
                  ? `${team.nRounds} ${team.nRounds === 1 ? "round" : "rounds"} together with these ${n} players. A new line-up starts its own numbers.`
                  : `Wins count over every event, averages are ${sEventName} only.`}
              </p>
            </section>
            {state.rounds.length > 1 && (
              <section className={S_SHEET_CARD}>
                <h3 className="font-bold">Earlier rounds</h3>
                <ul className="text-[15px]" data-testid="cb-history">
                  {state.rounds
                    .slice(-1 - N_EARLIER_MAX, -1)
                    .reverse()
                    .map((r) => {
                      const aWinners = ranking(r.entries).filter((e) => e.bWinner);
                      const bTogether = r.mode === "team";
                      return (
                        <li key={r.n} className="grid grid-cols-[2.4rem_4.5rem_minmax(0,1fr)_auto] gap-2 border-t border-muted/20 py-1.5 first:border-t-0">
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
          </div>
        )}
        {shown === "menu" && (
          <div className="flex flex-col gap-3">
            <SessionPicker sEvent={state.event} choice={saveChoice} onChoice={changeSaveChoice} />
            <p className="px-1 text-[13px] text-muted">{saveChoice.bOn ? "Each time you send is saved there too, with its scramble." : 'Turn on "Add to my session" under the timer to save your times there.'}</p>
            {bMeActive && n > 1 && <PlayerList aPlayers={aActive.filter((m) => m.pid !== identity.pid)} sRemove="Remove" removeLabel={(sPlayer) => `Remove ${sPlayer}`} onRemove={(sPid) => void room.kick(sPid)} />}
            {bMeActive && bCup && cup && championOf(cup) === null && (
              <button
                type="button"
                className={S_DANGER}
                onClick={() => {
                  setSheet(null);
                  void room.endCup(cup.nId);
                }}
              >
                End the tournament for everyone
              </button>
            )}
            <button type="button" className={S_DANGER} onClick={() => void leave()}>
              Leave room
            </button>
          </div>
        )}
      </Modal>

      {toast && (
        <div
          key={toast.nKey}
          className="rise-in fixed top-[calc(env(safe-area-inset-top)+12px)] left-1/2 z-50 -translate-x-1/2 max-w-[92vw] truncate rounded-full bg-fg px-4 py-2 text-sm font-bold text-bg shadow-lg"
          role="status"
          data-testid="cb-notice"
        >
          {toast.sText}
        </div>
      )}
    </div>
  );
}
