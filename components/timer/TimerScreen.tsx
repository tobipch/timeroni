"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type PointerEvent as ReactPointerEvent } from "react";
import { flushSync } from "react-dom";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { BluetoothIcon, CloseIcon, CubeIcon, KeyboardIcon, LockIcon, MoonStarsIcon, SpinnerIcon, StackmatIcon, CrownIcon } from "@/components/Icons";
import { SessionPill } from "@/components/session/SessionPill";
import { isEditableTarget, isModalOpen } from "@/components/timer/keyTarget";
import { ManualEntry } from "@/components/timer/ManualEntry";
import { PenaltyBar } from "@/components/timer/PenaltyBar";
import { ScrambleBar } from "@/components/timer/ScrambleBar";
import { ScramblePreview } from "@/components/timer/ScramblePreview";
import { CustomStatsSheet } from "@/components/session/CustomStatsSheet";
import { timerStatCount } from "@/lib/stats/customAverages";
import { BldMemoLine } from "@/components/timer/BldMemoLine";
import { RecentAttempts } from "@/components/timer/RecentAttempts";
import { TimerStats } from "@/components/timer/TimerStats";
import { Modal } from "@/components/Modal";
import { getDataStore, useData } from "@/lib/data/client";
import type { Session, Solve } from "@/lib/db/schema";
import { playInspectionAlert, unlockAudio } from "@/lib/platform/audio";
import { launchConfetti } from "@/lib/platform/confetti";
import { connectBtTimer, onBtTimerPacket, useBtTimer } from "@/lib/platform/btTimer";
import { connectStackmat, onStackmatPacket, useStackmat } from "@/lib/platform/stackmat";
import type { StackmatEvent } from "@/lib/timer/stackmat";
import { onSmartCubeEvent, reconnectSmartCube, setSmartCubeScramble, smartCubeMode, useSmartCube } from "@/lib/platform/smartCube";
import { SmartCubeLine } from "./SmartCubeLine";
import { checkGoals, type GoalNews } from "@/lib/goals/client";
import { setShownScramble } from "@/lib/scramble/shownScramble";
import { historyLabel, scrambleHistory } from "@/lib/scramble/history";
import { GoalToast } from "./GoalToast";
import { SyncNudge } from "./SyncNudge";
import { getAccount } from "@/lib/sync/client";
import { openFriends, setFriendsSlot, tellPhase, tellSolve } from "@/lib/friends/timerLink";
import { getServerTimerRace, getTimerRace, giveResult, subscribeTimerRace } from "@/lib/play/timerRace";
import { useFriendsOn } from "@/components/friends/useFriendsOn";
import { setFeedbackHint } from "@/lib/feedback/hint";
import { isSyncNudgeDue, markNudgeDismissed, markNudgeShown, N_NUDGE_DELAY_MS, N_NUDGE_MIN_SOLVES, readNudgeState } from "@/lib/sync/syncNudge";
import { FmcEntry, MultiEntry } from "./CountEntry";
import { RecordCrown, RecordToast, type RecordNews } from "./RecordCrown";
import { useRecords } from "@/lib/records/client";
import { averageSize, averageValue, isBestWcaAverage, M_TIER_COLOUR, recordHits, recordTier, singleValue, topTier, type RegionRecords } from "@/lib/records/records";
import { preventGhostClicks } from "@/lib/platform/ghostClicks";
import { triggerHaptic } from "@/lib/platform/haptics";
import { useWakeLock } from "@/components/useWakeLock";
import { generateScramble } from "@/lib/scramble/cubing";
import { countKindOf, getEvent } from "@/lib/scramble/events";
import { oldScrambleOf, pickOldScramble } from "@/lib/scramble/oldScrambles";
import { subscribeRedo, takeRedo } from "@/lib/scramble/redo";
import { ScrambleQueue } from "@/lib/scramble/scrambleQueue";
import { scrambleStash } from "@/lib/scramble/scrambleStash";
import { reserveKeys } from "@/lib/scramble/reserve";
import { parseScrambleKey, scrambleKey } from "@/lib/scramble/scrambleTypes";
import { getServerSettings, getSettings, subscribeSettings, updateSettings, type Settings } from "@/lib/settings/settings";
import { buildRounds } from "@/lib/stats/compsim";
import { PbLine } from "./PbLine";
import { useTypingPad } from "@/components/timer/typingPad";
import { TypingList } from "@/components/timer/TypingList";
import type { Medal } from "@/lib/medals/medals";
import { OldScrambleCard, OldScrambleLine } from "./OldScrambleCard";
import { RoundProgress } from "./RoundProgress";
import { isBestSingle, topSingleRank } from "@/lib/stats/summary";
import { isLikelyMisstart } from "@/lib/stats/misstart";
import { newBests, type NewBest } from "@/lib/stats/newBests";
import { nextForAo5Best } from "@/lib/stats/prediction";
import { sessionData } from "@/lib/stats/sessionCache";
import type { AverageKey, SessionStats } from "@/lib/stats/summary";
import { useDayStart } from "@/components/stats/useDayStart";
import { countSince } from "@/lib/stats/daily";
import { countSignal, noteSolve } from "@/lib/signals/collect";
import { S_SCRAMBLE_MARK } from "@/lib/vitals/collect";
import { formatStat, precisionFor, solveText } from "@/lib/stats/format";
import { isBestMulti, multiPenalty } from "@/lib/stats/multi";
import { crossedWarning, formatInspection, inspectionStage, inspectionSuffix } from "@/lib/timer/inspection";
import {
  initialTimerState,
  inspectionStartOf,
  transition,
  type SolveResult,
  type TimerConfig,
  type TimerEvent,
  N_RESUME_COUNTDOWN_MS,
  type TimerState,
  type TimerPhase,
} from "@/lib/timer/machine";
import { classifySwipe, isSwipeStarted, type SwipeDirection } from "@/lib/timer/gesture";
import { formatMs, formatResult, formatRunning, N_MS_PER_MOVE, type Penalty } from "@/lib/timer/time";

// Off by default: loaded only when it is turned on and a medal was upgraded.
const MedalToast = dynamic(() => import("@/components/medals/MedalToast").then((m) => m.MedalToast), { ssr: false });
/** Medals are counted when the stop itself (save, confetti) is over. */
const N_MEDAL_DELAY_MS = 700;

const A_ACTIVE_PHASES: readonly TimerPhase[] = ["inspecting", "holding", "ready", "countdown", "running"];

/**
 * Pointer/key events carry event.timeStamp on the performance.now() time base.
 * Very old engines used epoch time; fall back to "now" for those.
 */
function eventTime(e: Event): number {
  const nNow = performance.now();
  return e.timeStamp > 0 && e.timeStamp <= nNow + 1000 ? e.timeStamp : nNow;
}

function isAttemptOver(state: TimerState): state is Extract<TimerState, { phase: "stopped" | "result" }> {
  return state.phase === "stopped" || state.phase === "result";
}

/** Hold time and inspection are global settings (as in CubeTime); the phases come from the session. */
function timerConfig(session: Session | null, settings: Settings): TimerConfig {
  return {
    nHoldMs: settings.nHoldMs,
    bInspection: settings.bInspection && !getTimerRace()?.bNoInspection,
    nPhases: session?.type === "multiphase" ? (session.nPhases ?? 2) : 1,
  };
}

interface Shown {
  timeMs: number;
  penalty: Penalty;
}


/** Split times per phase (differences of the cumulative split points). */
/** Two-finger tap = DNF: second finger within this gap, both lifted within the max time, little movement. */
const N_TWO_TAP_GAP_MS = 250;
/** A hold from rest changes the screen only after this long (a swipe is recognised well before). Not shorter
 * than the two-finger gap: a second finger after the arming would flash 0.00 and hide the chrome for a frame. */
const N_ARMING_MS = N_TWO_TAP_GAP_MS;
const N_TWO_TAP_MAX_MS = 500;
const N_TWO_TAP_SLOP_PX = 15;

/** Averages whose bests are announced above the time: the event's WCA average, ao5 and ao12. */
function announcedBests(stats: SessionStats, sEvent: string): NewBest[] {
  const aKeys: AverageKey[] = averageSize(sEvent)?.bMean ? ["mo3", "ao5", "ao12"] : ["ao5", "ao12"];
  return newBests(stats, aKeys);
}

/** A tap this soon after the solve was meant for the timer, not for "Discard". */
const N_DISCARD_GUARD_MS = 500;

function phaseDurations(aCumulative: readonly number[]): number[] {
  return aCumulative.map((n, i) => n - (aCumulative[i - 1] ?? 0));
}

/** Bottom cards of the timer (heights fixed per layout, no CLS): bars / strip, then image and stats. */
function footerLayout(imageSize: "small" | "medium" | "large" | null, bWideStats: boolean, bStats: boolean, nAbove: number) {
  const S_HALF = "h-[120px] w-[min(180px,calc((100vw-48px)/2))]";
  if (imageSize === "large") {
    return { sImageCard: "h-[210px] w-full", sStatsCard: "h-16 w-full", nFooterPx: nAbove + 210 + (bStats ? 12 + 64 : 0) };
  }
  if (imageSize === "medium") {
    return {
      sImageCard: "h-[150px] w-[min(260px,calc((100vw-48px)*0.55))]",
      sStatsCard: "h-[150px] w-[min(180px,calc((100vw-48px)*0.45))]",
      nFooterPx: nAbove + 150,
    };
  }
  if (bWideStats) return { sImageCard: S_HALF, sStatsCard: "h-16 w-full", nFooterPx: nAbove + 64 };
  return { sImageCard: S_HALF, sStatsCard: S_HALF, nFooterPx: nAbove + 120 };
}

/** Typing mode on a phone: a scramble longer than this takes the place of its image. */
const N_LONG_SCRAMBLE = 120;

/** The session whose scramble is locked: the lock stays when the timer tab is left and opened again. */
let sLockedSessionId: string | null = null;

export function TimerScreen() {
  const settings = useSyncExternalStore(subscribeSettings, getSettings, getServerSettings);
  const data = useData();
  const session = data.activeSession;
  // Every mode: typed times, FMC and MultiBLD are scrambled from the screen as well.
  useWakeLock();
  const [queue] = useState(() => new ScrambleQueue(generateScramble, "333", undefined, scrambleStash));
  const scrambleSlot = useSyncExternalStore(queue.subscribe, queue.getSnapshot, queue.getSnapshot);
  // The Solver tool starts from the scramble shown here.
  useEffect(() => {
    if (scrambleSlot.status === "error") countSignal("scramble_failed");
    if (scrambleSlot.status !== "ready") return;
    setShownScramble({ sKey: scrambleSlot.eventId, sScramble: scrambleSlot.scramble });
    // Speed report: when the first scramble of the visit was on screen.
    if (performance.getEntriesByName(S_SCRAMBLE_MARK).length === 0) performance.mark(S_SCRAMBLE_MARK);
  }, [scrambleSlot]);

  const [sLastSolveId, setLastSolveIdState] = useState<string | null>(null);
  /** Mirror of sLastSolveId that is current immediately (gestures must not wait for a render). */
  const lastSolveIdRef = useRef<string | null>(null);
  const setLastSolveId = useCallback((sId: string | null) => {
    lastSolveIdRef.current = sId;
    setLastSolveIdState(sId);
  }, []);
  useEffect(() => {
    lastSolveIdRef.current = sLastSolveId;
  }, [sLastSolveId]);
  // Penalty / action bar: shown by swiping down (or after a manual entry), hidden by swiping up or a tap.
  const [bActionsVisible, setActionsVisible] = useState(false);
  const [bConfirmDelete, setConfirmDelete] = useState(false);
  const [bConfirmUnlock, setConfirmUnlock] = useState(false);
  const [bConfirmResume, setConfirmResume] = useState(false);
  /** The solve a resume continues (user request): its stop updates that solve instead of adding one. */
  const resumeRef = useRef<string | null>(null);
  const [goalNews, setGoalNews] = useState<GoalNews | null>(null);
  const dismissGoalNews = useCallback(() => setGoalNews(null), []);
  // Medals a solve upgraded (setting "Show medals on timer", off by default).
  const [aMedalNews, setMedalNews] = useState<Medal[]>([]);
  const dismissMedalNews = useCallback(() => setMedalNews([]), []);
  const medalTimeoutRef = useRef<number | null>(null);
  // Record crowns (user request): the records of the user's country and the pop-up of a record solve.
  const records = useRecords();
  const recordsRef = useRef<RegionRecords | null>(records);
  const [recordNews, setRecordNews] = useState<RecordNews | null>(null);
  const dismissRecordNews = useCallback(() => setRecordNews(null), []);
  // A deleted record solve takes its pop-up with it at once (user request), wherever it was deleted.
  const shownRecordNews = recordNews && data.solves.some((s) => s.id === recordNews.sId) ? recordNews : null;
  // Sync nudge (user request): after a real new best, for regular users without an account; rare.
  const [bSyncNudge, setSyncNudge] = useState(false);
  const nudgeTimeoutRef = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (nudgeTimeoutRef.current !== null) window.clearTimeout(nudgeTimeoutRef.current);
      if (medalTimeoutRef.current !== null) window.clearTimeout(medalTimeoutRef.current);
    },
    [],
  );
  /** Old scrambles (user request): the solve of this visit whose card may show; null once it is closed. */
  const [sOldCardId, setOldCardId] = useState<string | null>(null);
  const [bCustomStats, setCustomStats] = useState(false);
  // CubeTime's zen mode: only the time stays; a close button ends it.
  const [bZen, setZen] = useState(false);
  const btTimer = useBtTimer();
  const stackmat = useStackmat();
  const smartCube = useSmartCube();
  const bFriends = useFriendsOn();
  // A race among friends: its scramble takes the place of the own one, which waits (the queue stays as it is).
  const timerRace = useSyncExternalStore(subscribeTimerRace, getTimerRace, getServerTimerRace);
  const race = timerRace?.bOn ? timerRace : null;
  const friendsRef = useRef(bFriends);
  useEffect(() => {
    friendsRef.current = bFriends;
  });
  /** Where the stopping finger was (confetti origin); null for keyboard stops. */
  const stopPointRef = useRef<{ nX: number; nY: number } | null>(null);
  // CubeTime's scramble lock: solves keep the scramble; a swipe right asks to unlock first.
  const [bLocked, setLockedState] = useState(false);
  const bLockedRef = useRef(false);
  const setLocked = useCallback((b: boolean) => {
    bLockedRef.current = b;
    setLockedState(b);
    sLockedSessionId = b ? (getDataStore().getSnapshot().activeSession?.id ?? null) : null;
  }, []);
  useEffect(() => {
    bLockedRef.current = bLocked;
  }, [bLocked]);

  const elRoot = useRef<HTMLDivElement>(null);
  const elSurface = useRef<HTMLDivElement>(null);
  const elTime = useRef<HTMLDivElement>(null);
  const elLive = useRef<HTMLDivElement>(null);
  const elSuffix = useRef<HTMLSpanElement>(null);
  /** The engine's dispatch, for controls outside the touch surface (Cancel inspection). */
  const dispatchRef = useRef<(event: TimerEvent) => void>(() => undefined);
  // A connected timer (Bluetooth, Stackmat) that drops out releases its hands, and a running attempt can then be stopped on the screen.
  useEffect(() => {
    if (btTimer.status !== "connected" && stackmat.status !== "connected") dispatchRef.current({ type: "ext-detach" });
  }, [btTimer.status, stackmat.status]);
  const textNodeRef = useRef<Text | null>(null);
  const machineRef = useRef<TimerState>(initialTimerState);
  const settingsRef = useRef<Settings>(settings);
  const sessionRef = useRef<Session | null>(session);
  const shownRef = useRef<Shown | null>(null);
  const bAwaitingSaveRef = useRef(false);
  /** Resolves when the latest solve's save has finished (a delete without prompt waits for it). */
  const savingRef = useRef<Promise<void>>(Promise.resolve());
  const typingSwipeRef = useRef<{ nX: number; nY: number } | null>(null);
  /** The click that ends a swipe with the mouse is no tap. */
  const bTypingSwipedRef = useRef(false);
  /** Actions for swipes and keyboard shortcuts; refreshed every render so handlers see current state. */
  const hidActionsRef = useRef(false);
  const commandsRef = useRef<{
    swipe: (direction: SwipeDirection) => void;
    penalty: (p: Penalty) => void;
    hideActions: () => void;
    deleteNow: () => void;
    dnf: () => void;
  }>({
    dnf: () => undefined,
    swipe: () => undefined,
    deleteNow: () => undefined,
    penalty: () => undefined,
    hideActions: () => undefined,
  });

  // Scramble history (user request): how many solves back the shown scramble is; 0 = the current one.
  const [nHistoryBackState, setHistoryBack] = useState(0);

  // A new session starts with a clean display (state adjusted during render, not in an effect).
  const [sShownSessionId, setShownSessionId] = useState<string | null>(null);
  if (session && session.id !== sShownSessionId) {
    setShownSessionId(session.id);
    // Show the latest solve of the session, so swipes and penalties work after a reload too.
    setLastSolveIdState(data.solves[0]?.id ?? null);
    setActionsVisible(false);
    // A locked scramble belongs to the session it was locked in (the ref follows in an effect).
    // (kept while the timer tab is left and opened again).
    setLockedState(sLockedSessionId === session.id);
    setHistoryBack(0);
  }

  const savedSolve = sLastSolveId ? (data.solves.find((s) => s.id === sLastSolveId) ?? null) : null;
  const pendingSolve = sLastSolveId ? (data.pending.find((s) => s.id === sLastSolveId) ?? null) : null;
  const lastSolve: Solve | null = savedSolve ?? pendingSolve;
  const bTimerOnly = session?.type === "timeronly";
  /** FMC and MultiBLD: the result is entered (move count, cubes), never timed here (user request). */
  const countKind = bTimerOnly ? null : countKindOf(session?.event);
  /** MultiBLD makes its own scrambles (one per cube); the queue is not used. */
  const bNoQueue = bTimerOnly || countKind === "multi";
  // CubeTime "Timer Mode: Typing" (not available in multiphase sessions, as in CubeTime). The count events
  // have no touch surface either.
  const bManual = (settings.timerMode === "typing" && session?.type !== "multiphase") || countKind !== null;
  const bTypingMode = bManual && countKind === null;
  const typingPad = useTypingPad();
  const bPad = bTypingMode && typingPad !== "none";
  const [elPadSlot, setPadSlot] = useState<HTMLDivElement | null>(null);
  /** CubeTime's "+" in the penalty bar: typing a time in timer mode (not in multiphase sessions). */
  const bCanAddTime = session !== null && !bManual && session.type !== "multiphase" && (!race || race.bTurn);
  const sEvent = session?.event ?? null;
  // Smart cube: the scramble it follows (3x3, OH, 3BLD; user request). Set again after every solve, so a
  // locked scramble is followed again too.
  const cubeMode = smartCubeMode(session);
  const bCubeTracking = smartCube.status === "connected" && cubeMode !== null && !bManual;
  const sCubeScramble = !bCubeTracking ? null : race ? (race.bTurn ? race.sScramble : null) : scrambleSlot.status === "ready" ? scrambleSlot.scramble : null;
  useEffect(() => {
    if (smartCube.status === "connected") setSmartCubeScramble(sCubeScramble);
  }, [smartCube.status, sCubeScramble, sLastSolveId]);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
  useEffect(() => {
    sessionRef.current = session;
    if (session && session.id !== sLockedSessionId) sLockedSessionId = null;
  }, [session]);
  useEffect(() => {
    recordsRef.current = records;
  }, [records]);

  const idleText = useCallback((): string => {
    const shown = shownRef.current;
    const nDp = settingsRef.current.nTimesDp;
    return shown ? formatResult(shown.timeMs, shown.penalty, nDp) : formatMs(0, nDp);
  }, []);

  const setTimeText = useCallback((sText: string) => {
    const node = textNodeRef.current;
    if (!node || node.data === sText) return;
    // Long times (10+ minutes, "+") shrink to the screen width (CSS --time-chars); written only when the length changes.
    if (node.data.length !== sText.length) node.parentElement?.style.setProperty("--time-chars", String(sText.length));
    node.data = sText;
  }, []);

  const sTypingSession = bManual ? session?.id : undefined;
  // The time is a Text node written directly (no React render per frame). The node is the one
  // rendered by React ("0.000", also in the static HTML for a fast first paint); React never
  // updates it because its rendered content never changes.
  useEffect(() => {
    const el = elTime.current;
    if (!el) return;
    let node = el.firstChild;
    if (!(node instanceof Text)) {
      node = document.createTextNode("");
      el.replaceChildren(node);
    }
    const textNode = node as Text;
    textNode.data = idleText();
    textNode.parentElement?.style.setProperty("--time-chars", String(textNode.data.length));
    textNodeRef.current = textNode;
    return () => {
      textNodeRef.current = null;
    };
    // The time element is rendered in a different container in manual mode, one per session (new node).
  }, [idleText, bManual, sTypingSession]);

  // Keep the shown result in sync with penalty edits, deletes and undo.
  useEffect(() => {
    if (bAwaitingSaveRef.current) return;
    shownRef.current = lastSolve ? { timeMs: lastSolve.timeMs, penalty: lastSolve.penalty } : null;
    const phase = machineRef.current.phase;
    if (phase === "idle" || phase === "result") setTimeText(idleText());
    // settings.nTimesDp: re-format when "Times Displayed To" changes.
  }, [lastSolve, idleText, setTimeText, settings.nTimesDp]);


  // Zen mode also hides the tab bar (outside this component).
  useEffect(() => {
    const elHtml = document.documentElement;
    if (bZen) elHtml.dataset.zen = "";
    else delete elHtml.dataset.zen;
    return () => {
      delete elHtml.dataset.zen;
    };
  }, [bZen]);

  // The session's scramble type (comp sim always uses the WCA random state).
  const sScrambleType = session?.type === "compsim" ? undefined : session?.scrambleType;
  useEffect(() => {
    // Timer Only sessions have no scrambles: nothing is generated (MultiBLD makes its own).
    if (sEvent && !bNoQueue) queue.setEvent(scrambleKey(sEvent, sScrambleType, settings.bldScrambleSpec, settings.stepScrambleSpec));
  }, [queue, sEvent, bNoQueue, sScrambleType, settings.bldScrambleSpec, settings.stepScrambleSpec]);
  // Sessions whose scrambles take long to search: the first one is prepared here, so a switch does not wait for it.
  const sReserve = JSON.stringify(reserveKeys(data.sessions, session?.id ?? null, settings));
  useEffect(() => {
    if (!bNoQueue) queue.setReserve(JSON.parse(sReserve) as string[]);
  }, [queue, bNoQueue, sReserve]);
  // "Redo scramble" from the Time Detail: show that scramble once the session's queue is set up.
  const sSessionId = session?.id;
  useEffect(() => {
    if (!sSessionId || !sEvent || bNoQueue) return;
    const apply = () => {
      const sScramble = takeRedo(sSessionId);
      if (sScramble) queue.show(sScramble);
    };
    apply();
    return subscribeRedo(apply);
  }, [queue, sSessionId, sEvent, bNoQueue]);

  const saveSolve = useCallback(
    async (given: { nTimeMs: number; penalty: Penalty; phasesMs: number[] | null; multi?: { solved: number; attempted: number }; sScramble?: string; sComment?: string }) => {
      const slot = queue.getSnapshot();
      const now = getTimerRace();
      const race = now?.bTurn && now.sScramble !== null ? now : null;
      if (race) giveResult(given.nTimeMs, given.penalty);
      const result = race?.sScramble ? { ...given, sScramble: race.sScramble } : given;
      const bOwnScramble = result.sScramble !== undefined;
      bAwaitingSaveRef.current = true;
      let resolveSaved = () => undefined as void;
      savingRef.current = new Promise<void>((resolve) => {
        resolveSaved = resolve;
      });
      shownRef.current = { timeMs: result.nTimeMs, penalty: result.penalty };
      const sText = formatResult(result.nTimeMs, result.penalty, settingsRef.current.nTimesDp);
      setTimeText(sText);
      if (elLive.current) elLive.current.textContent = `Time: ${sText}`;
      setActionsVisible(false);
      // The next attempt removes an open or waiting sync nudge silently (not a "Not now").
      setSyncNudge(false);
      setFeedbackHint(false);
      if (nudgeTimeoutRef.current !== null) window.clearTimeout(nudgeTimeoutRef.current);
      nudgeTimeoutRef.current = null;
      setMedalNews([]);
      if (medalTimeoutRef.current !== null) window.clearTimeout(medalTimeoutRef.current);
      medalTimeoutRef.current = null;
      // Until the new solve is committed, nothing (penalty, delete) may act on the previous one.
      setLastSolveId(null);
      if (!bLockedRef.current && !bOwnScramble) {
        // Very rarely an old scramble comes back (never in comp sim rounds or with a scramble type).
        const session = sessionRef.current;
        const before = getDataStore().getSnapshot();
        const sOld = session && session.type !== "compsim" && slot.eventId === session.event && before.bSolvesComplete ? pickOldScramble(before.solves, session.event, Date.now()) : null;
        if (sOld !== null && sOld !== (slot.status === "ready" ? slot.scramble : "")) queue.show(sOld);
        else queue.advance();
      }
      queue.resume();
      getDataStore().resume();
      // "Redo scramble" can bring a PLL scramble into a session that is on WCA again: it stays a PLL one, never a PB.
      const sUsedType = bOwnScramble || slot.status !== "ready" ? undefined : (parseScrambleKey(slot.eventId).sType ?? getDataStore().getSnapshot().solves.find((s) => s.scramble === slot.scramble)?.scrambleType);
      let saved: Awaited<ReturnType<ReturnType<typeof getDataStore>["addSolve"]>> = null;
      try {
        saved = await getDataStore().addSolve({
          timeMs: result.nTimeMs,
          penalty: result.penalty,
          scramble: bOwnScramble ? (result.sScramble ?? "") : slot.status === "ready" && sessionRef.current?.type !== "timeronly" ? slot.scramble : "",
          ...(result.phasesMs ? { phasesMs: result.phasesMs } : {}),
          ...(result.multi ? { multi: result.multi } : {}),
          ...(result.sComment ? { comment: result.sComment } : {}),
          // The type of the scramble that was actually used (the session may have changed it since).
          ...(sUsedType ? { scrambleType: sUsedType } : {}),
        });
      } finally {
        bAwaitingSaveRef.current = false;
        setLastSolveId(saved ? saved.solve.id : null);
        setOldCardId(saved ? saved.solve.id : null);
        if (saved) {
          noteSolve(performance.now());
          tellSolve(saved.solve);
          race?.onSaved(saved.solve);
        }
        // Only now: a delete waiting for this save must see the new solve id (WebKit ran it earlier).
        resolveSaved();
      }
      const aWithNew = saved ? [saved.solve, ...getDataStore().getSnapshot().solves.filter((s) => s.id !== saved.solve.id)] : [];
      // A false start gets no celebration (user request): "Too fast?" stands below the time instead.
      if (saved && isLikelyMisstart(aWithNew)) {
        countSignal("misstart");
        stopPointRef.current = null;
        return;
      }
      // Only against the whole session (at start-up only the newest solves may be loaded yet).
      const bBest = saved !== null && getDataStore().getSnapshot().bSolvesComplete && (saved.solve.multi ? isBestMulti(aWithNew, saved.solve) : isBestSingle(aWithNew, saved.solve));
      // Record crowns: the single and the WCA average it completes (comp sim: the round it ends).
      const news = saved ? recordNewsFor(saved.solve, aWithNew, sessionRef.current?.type === "compsim", recordsRef.current, settingsRef.current.nTimesDp, bBest) : null;
      if (news) setRecordNews(news);
      const aConfetti = news ? [M_TIER_COLOUR[topTier(news.aHits)], "#ffffff"] : undefined;
      if (saved && settingsRef.current.bShowConfetti && (bBest || news)) {
        const elTimeNode = elTime.current;
        const rect = elTimeNode?.getBoundingClientRect();
        // Entered results (FMC, MultiBLD) have no time on screen: the confetti starts in the middle.
        const point = stopPointRef.current ?? (rect ? { nX: rect.left + rect.width / 2, nY: rect.top + rect.height / 2 } : { nX: window.innerWidth / 2, nY: window.innerHeight / 2 });
        if (point) launchConfetti(point.nX, point.nY, aConfetti);
        triggerHaptic("success");
      } else if (saved && !saved.solve.multi && getDataStore().getSnapshot().bSolvesComplete && ((topSingleRank(aWithNew, saved.solve) ?? 0) > 1 || (sessionRef.current?.type !== "compsim" && announcedBests(sessionData(getDataStore().getSnapshot().solves[0] === saved.solve ? getDataStore().getSnapshot().solves : aWithNew).stats, saved.solve.event).length > 0))) {
        // A top-10 single of a long session or a new best average (the line above the time): a haptic, no confetti.
        triggerHaptic("success");
      }
      stopPointRef.current = null;
      // Not on top of the card of an old scramble.
      if (saved && bBest && !oldScrambleOf(aWithNew, saved.solve)) {
        syncNudgeDue(aWithNew.length - 1)
          .then((bDue) => {
            if (!bDue) return;
            nudgeTimeoutRef.current = window.setTimeout(() => {
              nudgeTimeoutRef.current = null;
              // Only while the timer stands still: an attempt started meanwhile postpones it to the next best.
              const sPhase = elRoot.current?.dataset.phase;
              if (sPhase !== "idle" && sPhase !== "result") return;
              markNudgeShown(Date.now());
              setSyncNudge(true);
            }, N_NUDGE_DELAY_MS);
          })
          .catch((error: unknown) => getDataStore().logError("sync", `Sync nudge: ${String(error)}`));
      }
      // Goals tool: a pop-up when this solve reaches a goal of its session (once per goal and day).
      if (saved) {
        checkGoals(saved.solve.sessionId)
          .then((news) => {
            if (!news) return;
            setGoalNews(news);
            triggerHaptic("success");
          })
          .catch((error: unknown) => getDataStore().logError("Goals", String(error)));
      }
      // Medals look at every stored solve: a moment later, and only while the timer stands still.
      if (saved && settingsRef.current.bMedalsOnTimer) {
        const { solve } = saved;
        const isStill = () => elRoot.current?.dataset.phase === "idle" || elRoot.current?.dataset.phase === "result";
        medalTimeoutRef.current = window.setTimeout(() => {
          medalTimeoutRef.current = null;
          if (!isStill()) return;
          import("@/lib/medals/client")
            .then(({ checkMedals }) => checkMedals(solve, recordsRef.current))
            .then((aMedals) => {
              // Deleted or a new attempt meanwhile: no pop-up.
              if (aMedals.length === 0 || !isStill() || getDataStore().getSnapshot().solves[0]?.id !== solve.id) return;
              setMedalNews(aMedals);
              triggerHaptic("success");
            })
            .catch((error: unknown) => getDataStore().logError("Medals", String(error)));
        }, N_MEDAL_DELAY_MS);
      }
    },
    [queue, setLastSolveId, setTimeText],
  );

  /** The stop of a resumed attempt: the solve gets the new time (same scramble, no new solve). */
  const saveResumed = useCallback(
    async (sId: string, result: SolveResult) => {
      bAwaitingSaveRef.current = true;
      shownRef.current = { timeMs: result.nTimeMs, penalty: result.penalty };
      const sText = formatResult(result.nTimeMs, result.penalty, settingsRef.current.nTimesDp);
      setTimeText(sText);
      if (elLive.current) elLive.current.textContent = `Time: ${sText}`;
      queue.resume();
      const store = getDataStore();
      store.resume();
      try {
        await store.setResult(sId, result.nTimeMs, result.penalty);
      } finally {
        bAwaitingSaveRef.current = false;
      }
    },
    [queue, setTimeText],
  );

  const startResume = () => {
    const solve = lastSolveIdRef.current ? getDataStore().getSnapshot().solves.find((s) => s.id === lastSolveIdRef.current) : undefined;
    if (!solve || bAwaitingSaveRef.current) return;
    setActionsVisible(false);
    resumeRef.current = solve.id;
    dispatchRef.current({ type: "resume", t: performance.now(), nTimeMs: solve.timeMs, penalty: solve.penalty });
    if (machineRef.current.phase !== "countdown") resumeRef.current = null;
  };

  // The timer engine: native listeners, no React state during an attempt.
  useEffect(() => {
    const elRootNode = elRoot.current;
    const elSurfaceNode = elSurface.current;
    if (!elRootNode || !elSurfaceNode) return;
    const elHtml = document.documentElement;

    let nHoldTimeout: number | null = null;
    let nArmingTimeout: number | null = null;
    let nRaf: number | null = null;
    let nPrevInspectionElapsed = 0;

    /** Inspection colour stage and "[+2]" marker (set per frame while inspecting). */
    const setInspectionMarks = (stage: string | null, sSuffix: string) => {
      if (stage) elRootNode.dataset.warn = stage;
      else delete elRootNode.dataset.warn;
      const elSuffixNode = elSuffix.current;
      if (elSuffixNode && elSuffixNode.textContent !== sSuffix) elSuffixNode.textContent = sSuffix;
    };

    const clearHoldTimeout = () => {
      if (nHoldTimeout !== null) window.clearTimeout(nHoldTimeout);
      nHoldTimeout = null;
    };
    const clearArming = () => {
      if (nArmingTimeout !== null) window.clearTimeout(nArmingTimeout);
      nArmingTimeout = null;
      delete elRootNode.dataset.arming;
    };

    const frame = () => {
      nRaf = null;
      const state = machineRef.current;
      const nNow = performance.now();
      if (state.phase === "running") {
        setTimeText(formatRunning(nNow - state.nStart, settingsRef.current.nTimerUpdate));
      } else if (state.phase === "countdown") {
        // Shown like the inspection: whole seconds left (3, 2, 1).
        setTimeText(String(Math.max(1, Math.ceil((state.nCountdownStart + N_RESUME_COUNTDOWN_MS - nNow) / 1000))));
        dispatch({ type: "tick", t: nNow });
      } else {
        const nInspectionStart = inspectionStartOf(state);
        if (nInspectionStart === null) return;
        const nElapsed = nNow - nInspectionStart;
        const nWarning = crossedWarning(nPrevInspectionElapsed, nElapsed);
        nPrevInspectionElapsed = nElapsed;
        if (nWarning !== null) {
          playInspectionAlert(nWarning, settingsRef.current.inspectionAlert);
          triggerHaptic("warning");
        }
        setInspectionMarks(inspectionStage(nElapsed), inspectionSuffix(nElapsed));
        setTimeText(formatInspection(nElapsed, settingsRef.current.bInspectionCountdown));
        dispatch({ type: "tick", t: nNow });
        if (inspectionStartOf(machineRef.current) === null && machineRef.current.phase !== "running") return;
      }
      nRaf = requestAnimationFrame(frame);
    };

    const ensureFrameLoop = () => {
      if (nRaf === null) nRaf = requestAnimationFrame(frame);
    };

    const onPhaseChange = (prev: TimerState, next: TimerState) => {
      elRootNode.dataset.phase = next.phase;
      tellPhase(next.phase);
      const bHoldPhase = next.phase === "holding" || next.phase === "ready";
      if (prev.phase === "holding") clearHoldTimeout();
      if (!bHoldPhase) clearArming();
      // A hold from rest is "arming" for its first N_ARMING_MS (user request: a swipe for the penalty bar
      // made the UI flash red / 0.000 / hidden): the screen only changes once the press is clearly a hold.
      // This also covers "ready" (a hold time shorter than the arming, e.g. 0), so a two-finger tap never flashes.
      const bStartArming =
        bHoldPhase && inspectionStartOf(next) === null && (prev.phase === "idle" || prev.phase === "result");
      const bArming = bStartArming || (bHoldPhase && nArmingTimeout !== null);
      if (A_ACTIVE_PHASES.includes(next.phase) && !bArming) {
        elHtml.dataset.solving = "";
        // An attempt always shows (and uses) the current scramble again.
        setHistoryBack(0);
      } else delete elHtml.dataset.solving;
      if (bStartArming) {
        elRootNode.dataset.arming = "";
        nArmingTimeout = window.setTimeout(() => {
          nArmingTimeout = null;
          delete elRootNode.dataset.arming;
          const phase = machineRef.current.phase;
          if (phase !== "holding" && phase !== "ready") return;
          elHtml.dataset.solving = "";
          setHistoryBack(0);
          setTimeText(formatMs(0, settingsRef.current.nTimesDp));
        }, N_ARMING_MS);
      }

      switch (next.phase) {
        case "holding":
          if (!bArming && inspectionStartOf(next) === null) setTimeText(formatMs(0, settingsRef.current.nTimesDp));
          nHoldTimeout = window.setTimeout(() => {
            nHoldTimeout = null;
            dispatch({ type: "tick", t: performance.now() });
          }, timerConfig(sessionRef.current, settingsRef.current).nHoldMs);
          break;
        case "ready":
          if (!bArming && inspectionStartOf(next) === null) setTimeText(formatMs(0, settingsRef.current.nTimesDp));
          triggerHaptic("ready");
          break;
        case "countdown":
          queue.pause();
          getDataStore().pause();
          setTimeText(String(N_RESUME_COUNTDOWN_MS / 1000));
          ensureFrameLoop();
          break;
        case "running":
          // Nothing else may run on the main thread during the solve.
          queue.pause();
          getDataStore().pause();
          setInspectionMarks(null, "");
          // A resumed attempt runs on from its time.
          setTimeText(formatRunning(Math.max(0, performance.now() - next.nStart), settingsRef.current.nTimerUpdate));
          triggerHaptic("start");
          ensureFrameLoop();
          break;
        case "inspecting":
          if (prev.phase === "idle" || prev.phase === "result") {
            nPrevInspectionElapsed = 0;
            setInspectionMarks(null, "");
          }
          ensureFrameLoop();
          break;
        case "idle":
          setInspectionMarks(null, "");
          setTimeText(idleText());
          if (prev.phase === "countdown") {
            // Resume cancelled: the solve stays as it was.
            resumeRef.current = null;
          }
          if (prev.phase === "countdown" || prev.phase === "running") {
            // Running: a Stackmat went back to 0 without a stop, nothing is saved.
            queue.resume();
            getDataStore().resume();
          }
          break;
        case "stopped":
        case "result":
          break;
      }

      if (isAttemptOver(next) && !isAttemptOver(prev)) {
        setInspectionMarks(null, "");
        triggerHaptic("stop");
        const result: SolveResult = next.result;
        const sResumedId = resumeRef.current;
        resumeRef.current = null;
        if (sResumedId) void saveResumed(sResumedId, result);
        else void saveSolve(result);
      }
    };

    function dispatch(event: TimerEvent) {
      const prev = machineRef.current;
      const next = transition(prev, event, timerConfig(sessionRef.current, settingsRef.current));
      if (next === prev) return;
      machineRef.current = next;
      if (next.phase !== prev.phase) onPhaseChange(prev, next);
      else if (next.phase === "running" && prev.phase === "running" && next.splits.length > prev.splits.length) {
        triggerHaptic("start");
      }
    }

    dispatchRef.current = dispatch;

    // No attempt before the session is loaded (nowhere to save it) or, as in CubeTime, before the
    // scramble is there. Presses during an attempt always count.
    const canStart = () => {
      const phase = machineRef.current.phase;
      if (phase !== "idle" && phase !== "result") return true;
      const race = getTimerRace();
      if (race?.bOn) return race.bTurn;
      const session = sessionRef.current;
      return session !== null && (session.type === "timeronly" || queue.getSnapshot().status !== "loading");
    };

    // Swipes are only recognised for a single finger pressed while the timer stands still.
    // bPressed: the press also reached the timer (false while no scramble is there: swipe only).
    let swipe: { sId: string; nX0: number; nY0: number; nT0: number; bActive: boolean; bPressed: boolean } | null = null;
    // Two-finger tap (user request: quick DNF): a second finger shortly after the first, while the
    // timer stands still, aborts the hold; lifting both quickly without moving sets DNF.
    let twoTap: { M_starts: Map<string, { nX: number; nY: number }>; nT0: number; bMoved: boolean } | null = null;

    // Fingers that were down when the app was left (Control Center, a call, the app switcher) may never report
    // their end; an open two-finger tap would then swallow every later touch and the timer would not start.
    const dropGesture = () => {
      twoTap = null;
      swipe = null;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      e.preventDefault();
      const sId = `p:${e.pointerId}`;
      if (twoTap) {
        // A third finger: not a two-finger tap any more.
        twoTap.bMoved = true;
        return;
      }
      if (e.pointerType === "touch" && swipe && !swipe.bActive && swipe.sId !== sId && e.timeStamp - swipe.nT0 <= N_TWO_TAP_GAP_MS) {
        if (swipe.bPressed) {
          if (machineRef.current.phase === "inspecting") dispatch({ type: "reset" });
          else dispatch({ type: "cancel", id: swipe.sId });
        }
        twoTap = {
          M_starts: new Map([
            [swipe.sId, { nX: swipe.nX0, nY: swipe.nY0 }],
            [sId, { nX: e.clientX, nY: e.clientY }],
          ]),
          nT0: swipe.nT0,
          bMoved: false,
        };
        swipe = null;
        return;
      }
      const prevPhase = machineRef.current.phase;
      const bAtRest = prevPhase === "idle" || prevPhase === "result";
      if (bAtRest && sessionRef.current === null) return;
      if (prevPhase === "running") stopPointRef.current = { nX: e.clientX, nY: e.clientY };
      if (bAtRest) commandsRef.current.hideActions();
      if (!canStart()) {
        swipe = machineRef.current.pointers.length === 0 ? { sId, nX0: e.clientX, nY0: e.clientY, nT0: e.timeStamp, bActive: false, bPressed: false } : null;
        return;
      }
      unlockAudio();
      dispatch({ type: "press", t: eventTime(e), id: sId });
      const next = machineRef.current;
      // With inspection the press only arms it (the phase stays at rest until the release).
      const bArmed = (next.phase === "idle" || next.phase === "result") && next.bArmed === true;
      swipe =
        bAtRest && next.pointers.length === 1 && (bArmed || ["holding", "ready", "inspecting"].includes(next.phase))
          ? { sId, nX0: e.clientX, nY0: e.clientY, nT0: e.timeStamp, bActive: false, bPressed: true }
          : null;
    };
    const endTwoTapPointer = (sId: string, nT: number) => {
      if (!twoTap) return;
      twoTap.M_starts.delete(sId);
      if (twoTap.M_starts.size > 0) return;
      const bTap = !twoTap.bMoved && nT - twoTap.nT0 <= N_TWO_TAP_MAX_MS;
      twoTap = null;
      if (bTap) commandsRef.current.dnf();
    };
    // iOS Safari ignores touch-action for pinch zoom: two fingers on the timer must not start a zoom
    // (it cancels the touches, so the two-finger tap would only work on the second try).
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length > 1) e.preventDefault();
    };
    const onGestureStart = (e: Event) => e.preventDefault();
    const onPointerMove = (e: PointerEvent) => {
      const start = twoTap?.M_starts.get(`p:${e.pointerId}`);
      if (twoTap && start && Math.hypot(e.clientX - start.nX, e.clientY - start.nY) > N_TWO_TAP_SLOP_PX) twoTap.bMoved = true;
      if (!swipe || swipe.bActive || swipe.sId !== `p:${e.pointerId}`) return;
      if (!isSwipeStarted(e.clientX - swipe.nX0, e.clientY - swipe.nY0, settingsRef.current.nGestureDistance)) return;
      // The finger moves: this is a gesture, not a hold. Abort the hold (or the just-started inspection).
      swipe.bActive = true;
      if (!swipe.bPressed) return;
      if (machineRef.current.phase === "inspecting") dispatch({ type: "reset" });
      else dispatch({ type: "cancel", id: swipe.sId });
    };
    const onPointerUp = (e: PointerEvent) => {
      const sId = `p:${e.pointerId}`;
      if (twoTap?.M_starts.has(sId)) {
        endTwoTapPointer(sId, e.timeStamp);
        return;
      }
      if (swipe?.sId === sId) {
        const finished = swipe;
        swipe = null;
        if (finished.bActive) {
          const direction = classifySwipe(e.clientX - finished.nX0, e.clientY - finished.nY0, settingsRef.current.nGestureDistance);
          if (direction) commandsRef.current.swipe(direction);
          return;
        }
      }
      dispatch({ type: "release", t: eventTime(e), id: sId });
      // iOS allows sound from the end of a touch, not from its start.
      if (inspectionStartOf(machineRef.current) !== null) unlockAudio();
    };
    const onPointerCancel = (e: PointerEvent) => {
      // iOS may cancel both touches when it takes two fingers for a system gesture: counts as lifting.
      if (twoTap?.M_starts.has(`p:${e.pointerId}`)) {
        endTwoTapPointer(`p:${e.pointerId}`, e.timeStamp);
        return;
      }
      if (swipe?.sId === `p:${e.pointerId}`) swipe = null;
      dispatch({ type: "cancel", id: `p:${e.pointerId}` });
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target) || isModalOpen()) return;
      const state = machineRef.current;
      if (e.code === "Escape") {
        dispatch({ type: "reset" });
        return;
      }
      if ((state.phase === "idle" || state.phase === "result") && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        // Desktop equivalents of the gestures.
        const shortcut: Record<string, () => void> = {
          // As in CubeTime: the keyboard deletes without asking, the swipe asks first.
          Backspace: () => commandsRef.current.deleteNow(),
          Delete: () => commandsRef.current.deleteNow(),
          "+": () => commandsRef.current.swipe("right"),
          "1": () => commandsRef.current.penalty("none"),
          "2": () => commandsRef.current.penalty("plus2"),
          "3": () => commandsRef.current.penalty("dnf"),
        };
        const action = shortcut[e.key];
        if (action) {
          e.preventDefault();
          action();
          return;
        }
      }
      const bSpace = e.code === "Space";
      if (!bSpace && state.phase !== "running") return;
      e.preventDefault();
      if (e.repeat || !canStart()) return;
      unlockAudio();
      dispatch({ type: "press", t: eventTime(e), id: `k:${e.code}` });
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const sId = `k:${e.code}`;
      if (!machineRef.current.pointers.includes(sId)) return;
      e.preventDefault();
      dispatch({ type: "release", t: eventTime(e), id: sId });
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        // Releases are not delivered while hidden; drop all pointers (aborts a hold). An inspection
        // running when the app is left is dropped too, instead of ending as a 0.000 DNF in the
        // background (tester report: switching apps on iOS).
        if (inspectionStartOf(machineRef.current) !== null) dispatch({ type: "reset" });
        else dispatch({ type: "blur" });
        dropGesture();
        return;
      }
      dispatch({ type: "tick", t: performance.now() });
      if (machineRef.current.phase === "running" || inspectionStartOf(machineRef.current) !== null) ensureFrameLoop();
    };
    const onWindowBlur = () => {
      dispatch({ type: "blur" });
      dropGesture();
    };
    // Bluetooth timer (GAN) and Stackmat: its hands and its own time drive the attempt; ignored while nothing may start.
    const onTimerPacket = (packet: StackmatEvent, t: number) => {
      const phase = machineRef.current.phase;
      if ((phase === "idle" || phase === "result") && !canStart()) return;
      switch (packet.state) {
        case "hands-on":
          unlockAudio();
          dispatch({ type: "ext-hands-on", t });
          break;
        case "hands-off":
          dispatch({ type: "ext-hands-off" });
          break;
        case "get-set":
          dispatch({ type: "ext-ready" });
          break;
        case "running":
          // A Stackmat says how long it has been running already.
          dispatch({ type: "ext-start", t: t - (packet.nTimeMs ?? 0) });
          break;
        case "stopped":
          if (packet.nTimeMs !== undefined) dispatch({ type: "ext-stop", t, nTimeMs: packet.nTimeMs });
          break;
        case "reset":
          dispatch({ type: "ext-reset" });
          break;
        case "idle":
        case "finished":
          break;
      }
    };
    const offBtTimer = onBtTimerPacket(onTimerPacket);
    const offStackmat = onStackmatPacket(onTimerPacket);
    // Smart cube (3x3, OH: the first turn after the scramble starts, solved stops; 3BLD: solved stops).
    const offSmartCube = onSmartCubeEvent((event) => {
      const mode = smartCubeMode(sessionRef.current);
      if (!mode) return;
      if (event.type === "start") {
        if (mode !== "timed" || !canStart()) return;
        unlockAudio();
        dispatch({ type: "cube-start", t: event.t });
      } else if (event.type === "solved") {
        dispatch({ type: "cube-stop", t: event.t });
      }
    });
    const onContextMenu = (e: Event) => e.preventDefault();

    elSurfaceNode.addEventListener("pointerdown", onPointerDown);
    elSurfaceNode.addEventListener("touchstart", onTouchStart, { passive: false });
    elSurfaceNode.addEventListener("gesturestart", onGestureStart);
    const offGhostClicks = preventGhostClicks(elSurfaceNode);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerCancel);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onWindowBlur);
    document.addEventListener("visibilitychange", onVisibilityChange);
    elRootNode.addEventListener("contextmenu", onContextMenu);
    elRootNode.dataset.phase = machineRef.current.phase;

    return () => {
      offBtTimer();
      offStackmat();
      offSmartCube();
      clearHoldTimeout();
      clearArming();
      if (nRaf !== null) cancelAnimationFrame(nRaf);
      // Leaving mid-attempt (e.g. switching to manual entry) must not leave anything paused.
      const state = machineRef.current;
      if (state.phase === "running" || state.phase === "countdown") {
        queue.resume();
        getDataStore().resume();
      }
      machineRef.current = initialTimerState;
      elRootNode.dataset.phase = "idle";
      tellPhase("idle");
      delete elHtml.dataset.solving;
      elSurfaceNode.removeEventListener("pointerdown", onPointerDown);
      elSurfaceNode.removeEventListener("touchstart", onTouchStart);
      elSurfaceNode.removeEventListener("gesturestart", onGestureStart);
      offGhostClicks();
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerCancel);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onWindowBlur);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      elRootNode.removeEventListener("contextmenu", onContextMenu);
    };
  }, [bManual, idleText, queue, saveSolve, saveResumed, setTimeText]);

  // Away from the timer no further scrambles are prepared: the tools need the search for themselves. (After the
  // engine's effect, whose cleanup may resume the queue.)
  useEffect(() => {
    queue.resume();
    return () => queue.pause();
  }, [queue]);

  const setPenalty = (penalty: Penalty) => {
    const sId = lastSolveIdRef.current;
    if (sId && !bAwaitingSaveRef.current) void getDataStore().setPenalty(sId, penalty);
  };
  // Soft delete as everywhere (the solve stays in the trash); no undo toast, as in CubeTime.
  const deleteLast = async () => {
    const sId = lastSolveIdRef.current;
    if (!sId || bAwaitingSaveRef.current) return;
    // Then the solve before it is shown, exactly as it ended (time, +2 or DNF), so it can be edited too.
    const store = getDataStore();
    if (await store.deleteSolves([sId])) {
      setLastSolveId(store.getSnapshot().solves[0]?.id ?? null);
      setRecordNews((news) => (news?.sId === sId ? null : news));
    }
  };
  /** Deletes without asking (keyboard, or with the prompt off); right after a stop it waits for the save. */
  const deleteNow = async () => {
    await savingRef.current;
    await deleteLast();
  };

  useEffect(() => {
    commandsRef.current = {
      swipe: (direction) => {
        // Same mapping as CubeTime: left deletes, right gives a new scramble.
        if (direction === "right") {
          // Everybody in a race solves the same one.
          if (race) return;
          // New scramble (only when one is ready, so a swipe never waits on the generator).
          if (queue.getSnapshot().status !== "ready") return;
          if (bLockedRef.current) {
            setConfirmUnlock(true);
            return;
          }
          triggerHaptic("ready");
          queue.advance();
        } else if (direction === "left") {
          // Also right after a stop (save in flight): the dialog's Delete waits for the commit.
          if (!lastSolveIdRef.current && !bAwaitingSaveRef.current) return;
          triggerHaptic("stop");
          // "Show Solve Deletion Prompt" (on by default here, user decision).
          if (settingsRef.current.bPromptDelete) setConfirmDelete(true);
          else void deleteNow();
        } else if (direction === "down") {
          // Also right after a stop (the penalty buttons appear once the solve is committed) and,
          // where "+" is offered, without any solve.
          if (lastSolveIdRef.current || bAwaitingSaveRef.current || bCanAddTime) setActionsVisible(true);
        } else if (!hidActionsRef.current) {
          // Up closes the penalty bar (its press did already); without one it opens the race or the friends' menu.
          if (timerRace) timerRace.onOpen();
          else if (friendsRef.current) openFriends();
        }
      },
      penalty: (penalty) => setPenalty(penalty),
      dnf: () => {
        const sId = lastSolveIdRef.current;
        if (!sId || bAwaitingSaveRef.current) return;
        // A toggle (user request): a DNF becomes OK again. An inspection DNF has no time, so it stays.
        const store = getDataStore();
        const solve = store.getSnapshot().solves.find((x) => x.id === sId);
        if (solve?.penalty === "dnf" && solve.timeMs === 0) return;
        triggerHaptic("confirm");
        void store.setPenalty(sId, solve?.penalty === "dnf" ? "none" : "dnf");
      },
      deleteNow: () => void deleteNow(),
      hideActions: () => {
        hidActionsRef.current = bActionsVisible;
        setActionsVisible(false);
      },
    };
  });

  // Resume (user request): the newest solve of a single-phase timer session that has a time (not an inspection DNF).
  const bCanResume =
    savedSolve !== null && !race && !bManual && session?.type !== "multiphase" && savedSolve.id === data.solves[0]?.id && savedSolve.timeMs > 0 && !savedSolve.phasesMs && !savedSolve.multi;
  const bCompsim = session?.type === "compsim";
  const currentRound = useMemo(() => (bCompsim ? (buildRounds(data.solves)[0] ?? null) : null), [bCompsim, data.solves]);
  // Without the scramble image the stats take the full width in one low row (user request).
  // The keypad of the typing mode leaves no room for it on low screens and beside a long scramble (big cubes, Megaminx).
  const nScrambleLength = scrambleSlot.status === "ready" ? scrambleSlot.scramble.length : 0;
  const bScrambleImage = settings.bShowScrambleImage && !bNoQueue && !(bPad && (typingPad === "low" || nScrambleLength > N_LONG_SCRAMBLE));
  const imageSize = !bScrambleImage ? null : bPad && settings.scrambleImageSize === "large" ? "medium" : settings.scrambleImageSize;
  // Large: the image takes the whole width, the stats become the one-row card below it.
  const bWideStats = settings.bShowStatsOnTimer && (!bScrambleImage || imageSize === "large");
  const bBldEvent = /^\d{3}bf$/.test(session?.event ?? "");
  // Above the cards: the 28 px bars (BLD: the 6 px strip in its 26 px target) with the gaps and padding; no bars with the keypad.
  const layout = footerLayout(imageSize, bWideStats, settings.bShowStatsOnTimer, bPad ? 16 : bBldEvent ? 34 : 56);
  const { sImageCard, sStatsCard } = layout;
  const nFooterPx = bPad && !bScrambleImage && !settings.bShowStatsOnTimer ? 0 : layout.nFooterPx;
  // The banners of the shell stand above the bottom cards, not on the averages (user request 2026-12-23).
  // Not where fields are typed into: they need that space.
  const nBannerLiftPx = bManual ? 0 : nFooterPx;
  useEffect(() => {
    document.documentElement.style.setProperty("--timer-footer", `${nBannerLiftPx}px`);
  }, [nBannerLiftPx]);
  const aPhaseMs = lastSolve?.phasesMs && lastSolve.phasesMs.length > 1 ? phaseDurations(lastSolve.phasesMs) : null;
  const event = getEvent(session?.event ?? "333");
  const aScrambleHistory = useMemo(() => scrambleHistory(data.solves), [data.solves]);
  const nHistoryBack = race ? 0 : Math.min(nHistoryBackState, aScrambleHistory.length);
  const historySolve = nHistoryBack > 0 ? (aScrambleHistory[nHistoryBack - 1] ?? null) : null;
  const scrambleHistoryView = historySolve
    ? {
        sScramble: historySolve.scramble,
        sLabel: historyLabel(nHistoryBack),
        sTime: solveText(historySolve, precisionFor(historySolve.event, settings.nTimesDp)),
        nBack: nHistoryBack,
        nCount: aScrambleHistory.length + 1,
      }
    : null;
  // The scramble on screen (and in the image): the current one or the one swiped back to.
  const sShownScramble = historySolve ? historySolve.scramble : race ? race.sScramble : scrambleSlot.status === "ready" ? scrambleSlot.scramble : null;
  const sShownPuzzle = historySolve ? getEvent(historySolve.event).puzzle : event.puzzle;

  // The shown solve is the newest one: what it changed can be announced.
  const bNewest = lastSolve !== null && lastSolve.id === data.solves[0]?.id && data.bSolvesComplete;
  const bMisstart = useMemo(() => bNewest && isLikelyMisstart(data.solves), [bNewest, data.solves]);
  // Best single of the session (ties count, never a DNF, as the confetti): a crown above the time.
  const bBestSingle = lastSolve !== null && !bMisstart && lastSolve.penalty !== "dnf" && isBestSingle(data.solves, lastSolve);
  // A record single wears the record crown instead (NR / CR / WR, or under the own WCA PR, user requests).
  const singleTier = lastSolve && !bMisstart ? recordTier(singleValue(lastSolve), "single", records, lastSolve.event) : null;
  // "New PB: ao5 9.017" above the time (user request 2026-12-23); comp sim shows its rounds instead of averages.
  const aNewBests = useMemo(
    () => (bNewest && !bMisstart && !countKind && lastSolve ? announcedBests(sessionData(data.solves).stats, lastSolve.event).filter((best) => !bCompsim || best.key === "single") : []),
    [bNewest, bMisstart, countKind, lastSolve, data.solves, bCompsim],
  );
  // Places 2-10 of a session with 300+ solves get "PB n!" there (user request; place 1 is a new PB).
  const nTopRank = useMemo(
    () => (lastSolve && !lastSolve.multi && !bMisstart && data.bSolvesComplete ? topSingleRank(data.solves, lastSolve) : null),
    [lastSolve, bMisstart, data.solves, data.bSolvesComplete],
  );
  // The time that would make the next ao5 the session's best (user request 2026-12-23).
  const nextForPb = useMemo(() => {
    if (!data.bSolvesComplete || bCompsim || countKind) return null;
    const { stats } = sessionData(data.solves);
    return nextForAo5Best(stats.values, stats.averages.ao5.best?.nValue ?? null, stats.bestSingle?.nValue ?? null, settings.nTimesDp);
  }, [data.solves, data.bSolvesComplete, bCompsim, countKind, settings.nTimesDp]);
  // A solve on an old scramble: the card when it was faster, else a quiet line (user request).
  const oldScramble = useMemo(
    () => (bNewest && lastSolve && !bMisstart && !bCompsim ? oldScrambleOf(data.solves, lastSolve) : null),
    [bNewest, lastSolve, bMisstart, bCompsim, data.solves],
  );
  const bOldCard = oldScramble !== null && oldScramble.bImproved && lastSolve !== null && sOldCardId === lastSolve.id;
  const nToday = countSince(data.solves, useDayStart());
  const bShowRank = nTopRank !== null && nTopRank > 1 && !bBestSingle;
  const pbLine =
    lastSolve && (!singleTier || singleTier === "pr") && (aNewBests.length > 0 || bShowRank) ? (
      <PbLine key={lastSolve.id} aBests={aNewBests} nRank={bShowRank ? nTopRank : null} nDp={precisionFor(lastSolve.event, settings.nTimesDp)} sScramble={sShownScramble} bInline={bManual} crown={singleTier && <RecordCrown tier={singleTier} nWidth={22} nTagPx={8} bPop sTestId="record-crown-single" />} />
    ) : null;
  const timeElement = (
    <div className="relative">
      {singleTier && lastSolve && !pbLine && (
        <RecordCrown
          key={lastSolve.id}
          tier={singleTier}
          nWidth={26}
          nTagPx={9}
          bPop
          sClassName="hide-when-active pointer-events-none absolute bottom-full left-1/2 mb-1 -translate-x-1/2"
          sTestId="record-crown-single"
        />
      )}
      {bBestSingle && !singleTier && !pbLine && (
        <CrownIcon
          key={lastSolve.id}
          width="27"
          height="18"
          // Overlaps the empty top of the line box (leading-none), so the crown sits close to the digits.
          className="best-crown hide-when-active pointer-events-none absolute bottom-full left-1/2 -mb-1 -translate-x-1/2"
          data-testid="best-single-crown"
        />
      )}
      <div ref={elTime} data-testid="time" className="time-display leading-none">
        0.000
      </div>
      {/* "[+2]" / "[DNF]" next to the inspection time; positioned so the time never moves. */}
      <span ref={elSuffix} data-testid="inspection-penalty" className="absolute bottom-1 left-full ml-2 font-mono text-2xl font-bold whitespace-nowrap text-holding" />
    </div>
  );

  const focusTypingField = () => elRoot.current?.querySelector<HTMLInputElement>('input[aria-label="Enter time"]')?.focus({ preventScroll: true });

  /**
   * Typing mode: swipes as on the timer field, left deletes and right gives a new scramble (user request 2027-01-02).
   * Vertical moves scroll. Not from the scramble (own swipe) and the controls.
   */
  const typingPointerDown = (e: ReactPointerEvent) => {
    bTypingSwipedRef.current = false;
    typingSwipeRef.current = null;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (!e.isPrimary || !(e.target instanceof Element) || !e.currentTarget.contains(e.target) || e.target.closest("button, a, input, [data-testid='scramble-swipe']")) return;
    typingSwipeRef.current = { nX: e.clientX, nY: e.clientY };
  };
  const typingPointerUp = (e: ReactPointerEvent) => {
    const start = typingSwipeRef.current;
    if (!start || !e.isPrimary) return;
    typingSwipeRef.current = null;
    const direction = classifySwipe(e.clientX - start.nX, e.clientY - start.nY, settings.nGestureDistance);
    if (direction !== "left" && direction !== "right") return;
    bTypingSwipedRef.current = true;
    commandsRef.current.swipe(direction);
  };

  /** The typing button: the field takes the focus at once. */
  const toggleTyping = () => {
    flushSync(() => {
      updateSettings({ timerMode: bManual ? "timer" : "typing" });
    });
    if (!bManual && typingPad === "none") focusTypingField();
  };

  const scrambleElement = race?.wait ? (
    <p className="px-4 text-center text-lg text-muted" data-testid="race-wait">
      {race.wait}
    </p>
  ) : (
    <div className="pointer-events-auto max-h-full">
      <ScrambleBar
        slot={race?.sScramble ? { status: "ready", eventId: event.id, scramble: race.sScramble } : scrambleSlot}
        puzzle={sShownPuzzle}
        nFontSize={settings.nScrambleFontSize}
        bLocked={bLocked}
        onLockChange={race ? null : setLocked}
        onRetry={() => queue.retry()}
        history={scrambleHistoryView}
        onHistoryStep={(nDelta) => {
          if (race) return;
          // At the current scramble a swipe right gives a new one, as on the timer field (user request).
          if (nDelta < 0 && nHistoryBack === 0) commandsRef.current.swipe("right");
          else setHistoryBack(Math.max(0, Math.min(aScrambleHistory.length, nHistoryBack + nDelta)));
        }}
        nGestureDistance={settings.nGestureDistance}
        track={bCubeTracking && !scrambleHistoryView ? smartCube.view : null}
      />
      {bCubeTracking && cubeMode && !scrambleHistoryView && <SmartCubeLine view={smartCube.view} mode={cubeMode} />}
      {settings.bShowBldMemoLetters && session?.event === "333bf" && sShownScramble !== null && <BldMemoLine sScramble={sShownScramble} />}
    </div>
  );

  const belowTime = (
    <>
      {bTypingMode && lastSolve && !nextForPb && typingPad !== "low" && <p className="text-[15px] leading-5 text-muted">Last time</p>}
      {settings.bShowCancelInspection && !bManual && (
        <button
          type="button"
          className="show-when-inspecting pointer-events-auto rounded-lg px-4 py-1 font-semibold text-muted"
          onClick={() => dispatchRef.current({ type: "reset" })}
        >
          Cancel
        </button>
      )}
      {/* A DNF keeps its time visible (user request); not for inspection DNFs, which have no time. */}
      {lastSolve?.penalty === "dnf" && lastSolve.timeMs > 0 && (
        <p className="hide-when-active font-mono text-sm text-muted" data-testid="dnf-time">
          ({formatMs(lastSolve.timeMs, settings.nTimesDp)})
        </p>
      )}
      {aPhaseMs && (
        <p className="hide-when-active font-mono text-sm text-muted" data-testid="phases">
          {aPhaseMs.map((n, i) => `P${i + 1} ${formatMs(n, settings.nTimesDp)}`).join("  ")}
        </p>
      )}
      {bMisstart && (
        <p className="timer-actions hide-when-active flex items-center gap-1 text-[15px] text-muted" data-testid="misstart">
          Too fast?
          <button
            type="button"
            className="pointer-events-auto h-11 px-2 font-semibold text-accent-text"
            onClick={() => {
              if (lastSolve && Date.now() - lastSolve.createdAt >= N_DISCARD_GUARD_MS) void deleteLast();
            }}
          >
            Discard
          </button>
        </p>
      )}
      {oldScramble && !bOldCard && <OldScrambleLine old={oldScramble} nDp={settings.nTimesDp} />}
      {race?.note && (
        <p className="hide-when-active max-w-[34ch] text-center text-[15px] text-balance text-muted" role="status" data-testid="race-note">
          {race.note}
        </p>
      )}
      {nextForPb && !race && !bMisstart && !oldScramble && nextForPb.kind !== "impossible" && (
        // Low screens have no room for it above the streak badge.
        <p className="hide-when-active font-mono text-sm text-muted [@media(max-height:620px)]:hidden" data-testid="pb-target">
          {nextForPb.kind === "any" ? "Any time" : <span className="font-bold text-fg">{formatMs(nextForPb.nMaxMs, settings.nTimesDp)}</span>}
          {nextForPb.kind === "any" ? " is a new ao5 PB" : " or faster for an ao5 PB"}
        </p>
      )}
      {bCompsim && session && <RoundProgress round={currentRound} sEvent={session.event} nDp={precisionFor(session.event, settings.nTimesDp)} />}
      <div className="pointer-events-auto">
        {/* The keypad has +2 and DNF itself. */}
        {!bPad && (bActionsVisible || race?.bPenalty) && (savedSolve || bCanAddTime) && (
          <PenaltyBar
            penalty={savedSolve?.penalty ?? null}
            bShowAdd={bCanAddTime}
            onPenalty={setPenalty}
            onResume={bCanResume ? () => setConfirmResume(true) : undefined}
            onAddTime={(parsed) => {
              setTimeText(formatResult(parsed.nTimeMs, parsed.penalty, settings.nTimesDp));
              void saveSolve({ nTimeMs: parsed.nTimeMs, penalty: parsed.penalty, phasesMs: null }).then(() => setActionsVisible(true));
            }}
          />
        )}
      </div>
    </>
  );

  return (
    <>
      <div
        ref={elRoot}
        className="timer-root page-pad fixed inset-0 overflow-hidden"
        data-phase="idle"
        data-loading={scrambleSlot.status === "loading" && !bNoQueue && !race ? "" : undefined}
        data-zen={bZen ? "" : undefined}
        data-friends={bFriends ? "" : undefined}
        data-testid="timer-root"
      >
        {/* The full-screen touch surface sits below the controls (and below the hidden nav during a solve). */}
        {!bManual && <div ref={elSurface} className="absolute inset-0" data-testid="timer-surface" />}

        {/* Content area (excludes the navigation). Header and the bottom cards have fixed heights, so
            the time, anchored in the centre of the middle area, never moves. Everything that is not a
            control lets touches through to the surface (hold and swipe work anywhere). */}
        <div className={`pointer-events-none relative flex h-full w-full flex-col ${bTypingMode ? "typing-frame" : ""}`}>
          <header className="hide-when-active relative z-10 flex w-full items-center justify-between gap-2 px-4 pt-3 *:pointer-events-auto">
            <div className="min-w-0">
              <SessionPill bTimer />
            </div>
            <div className="flex h-[35px] shrink-0 items-center gap-2">
              {/* The session's solves of today, deliberately quiet; never squeezed (the pill truncates instead). All
                  solves are counted in the Sessions tab. */}
              {/* Not in comp sim: the session name needs the room there (the round shows below the time). */}
              {session && data.bSolvesComplete && !bCompsim && (
                <span className="text-[13px] whitespace-nowrap text-muted tabular-nums" data-testid="header-solve-count">
                  {nToday} today
                </span>
              )}
              {btTimer.bSupported && (btTimer.status !== "disconnected" || btTimer.bRemembered) && !bManual && (
                <button
                  type="button"
                  aria-label={btTimer.status === "connected" ? `${btTimer.sDeviceName ?? "Bluetooth timer"} connected` : "Connect Bluetooth timer"}
                  aria-pressed={btTimer.status === "connected"}
                  className={`flex h-[35px] w-[35px] items-center justify-center ${btTimer.status === "connected" ? "text-accent-text" : "text-muted"}`}
                  data-testid="bt-timer-button"
                  disabled={btTimer.status === "connecting"}
                  onClick={() => {
                    if (btTimer.status === "disconnected") void connectBtTimer();
                  }}
                >
                  {btTimer.status === "connecting" ? <SpinnerIcon /> : <BluetoothIcon />}
                </button>
              )}
              {btTimer.bSupported && (smartCube.status !== "disconnected" || smartCube.bRemembered) && !bManual && (
                <button
                  type="button"
                  aria-label={smartCube.status === "connected" ? `${smartCube.sDeviceName ?? "Smart cube"} connected` : "Connect smart cube"}
                  aria-pressed={smartCube.status === "connected"}
                  className={`flex h-[35px] w-[35px] items-center justify-center ${smartCube.status === "connected" ? "text-accent-text" : "text-muted"}`}
                  data-testid="smart-cube-button"
                  disabled={smartCube.status === "connecting"}
                  onClick={() => {
                    if (smartCube.status === "disconnected") void reconnectSmartCube();
                  }}
                >
                  {smartCube.status === "connecting" ? <SpinnerIcon /> : <CubeIcon />}
                </button>
              )}
              {stackmat.bSupported && (stackmat.status !== "off" || stackmat.bRemembered) && !bManual && (
                <button
                  type="button"
                  aria-label={stackmat.status === "connected" ? "Stackmat connected" : stackmat.status === "off" ? "Connect Stackmat" : "Stackmat: no signal yet"}
                  aria-pressed={stackmat.status === "connected"}
                  className={`flex h-[35px] w-[35px] items-center justify-center ${stackmat.status === "connected" ? "text-accent-text" : "text-muted"}`}
                  data-testid="stackmat-button"
                  disabled={stackmat.status === "connecting"}
                  onClick={() => {
                    if (stackmat.status === "off") void connectStackmat();
                  }}
                >
                  {stackmat.status === "connecting" ? <SpinnerIcon /> : <StackmatIcon />}
                </button>
              )}
              {settings.bShowTypingButton && session && session.type !== "multiphase" && countKind === null && (
                <button
                  type="button"
                  aria-label="Type times"
                  aria-pressed={bManual}
                  className={`flex h-[35px] w-[35px] items-center justify-center ${bManual ? "text-accent-text" : "text-muted"}`}
                  onClick={toggleTyping}
                >
                  <KeyboardIcon />
                </button>
              )}
              {settings.bShowZenMode && (
                <button type="button" aria-label="Zen Mode" className="flex h-[35px] w-[35px] items-center justify-center text-accent-text" onClick={() => setZen(true)}>
                  <MoonStarsIcon />
                </button>
              )}
              {race ? null : bLocked ? (
                <button type="button" aria-label="Unlock scramble" className="flex h-[35px] w-[35px] items-center justify-center text-accent-text" onClick={() => setConfirmUnlock(true)}>
                  <LockIcon />
                </button>
              ) : (
                scrambleSlot.status === "loading" && !bNoQueue && (
                  <span role="status" aria-label="Generating scramble" className="flex h-[35px] w-[35px] items-center justify-center text-muted">
                    <SpinnerIcon />
                  </span>
                )
              )}
            </div>
          </header>

          {/* The friends' line; on the timer it lies over the stage, so the time does not move. */}
          {bFriends && <div ref={setFriendsSlot} className={`fr-slot hide-when-active ${bManual ? "" : "fr-over"}`} data-race={timerRace ? "" : undefined} />}
          {countKind && session ? (
            // FMC / MultiBLD: entry fields instead of the timer, in plain flow (scrolls on small screens).
            <div className="pointer-events-auto relative z-10 flex min-h-0 flex-1 flex-col items-center justify-center-safe gap-3 overflow-y-auto px-4 py-2" data-testid="count-area">
              {countKind === "fmc" && <div className="hide-when-active">{scrambleElement}</div>}
              {countKind === "fmc" ? (
                <FmcEntry
                  key={session.id}
                  sSessionId={session.id}
                  sScramble={scrambleSlot.status === "ready" ? scrambleSlot.scramble : null}
                  lastSolve={lastSolve}
                  onSave={(r) =>
                    saveSolve({ nTimeMs: r.nMoves === null ? 0 : r.nMoves * N_MS_PER_MOVE, penalty: r.nMoves === null ? "dnf" : "none", phasesMs: null, ...(r.sSolution ? { sComment: r.sSolution } : {}) })
                  }
                />
              ) : (
                <MultiEntry
                  key={session.id}
                  sSessionId={session.id}
                  lastSolve={lastSolve}
                  onSave={(r) =>
                    saveSolve({ nTimeMs: r.nTimeMs, penalty: multiPenalty(r), phasesMs: null, multi: { solved: r.solved, attempted: r.attempted }, sScramble: r.sScramble })
                  }
                />
              )}
              {bCompsim && <RoundProgress round={currentRound} sEvent={session.event} nDp={precisionFor(session.event, settings.nTimesDp)} />}
            </div>
          ) : bManual ? (
            // Manual entry: nothing is timed here, so plain flow; scrolls instead of overlapping on small screens.
            // "Safe" centring: when it overflows, it starts at the top (centred, the scramble's start was cut off for good).
            // A click next to the controls goes to the field; a button (Save time, penalties) leaves the focus there.
            <div
              className="pointer-events-auto relative z-10 flex min-h-0 flex-1 touch-pan-y flex-col items-center justify-evenly gap-2 overflow-hidden px-4 py-2"
              data-testid="typing-area"
              onPointerDown={typingPointerDown}
              onPointerUp={typingPointerUp}
              onPointerCancel={() => {
                typingSwipeRef.current = null;
              }}
              onMouseDown={(e) => {
                if (e.target instanceof Element && e.target.closest("button")) e.preventDefault();
              }}
              onClick={(e) => {
                // Not from a dialog of a child (portalled, but its clicks bubble here), nor while text is selected.
                if (bPad || bTypingSwipedRef.current || !(e.target instanceof Element) || !e.currentTarget.contains(e.target) || e.target.closest("button, a, input, label")) return;
                if (window.getSelection()?.isCollapsed !== false) focusTypingField();
              }}
            >
              {/* A very long scramble scrolls; the time stays in view. */}
              {!bTimerOnly && <div className="hide-when-active min-h-0 max-w-full shrink overflow-y-auto">{scrambleElement}</div>}
              {session && (
                <ManualEntry
                  key={session.id}
                  time={
                    <>
                      {pbLine}
                      {timeElement}
                    </>
                  }
                  below={belowTime}
                  last={
                    savedSolve
                      ? { sText: formatResult(savedSolve.timeMs, savedSolve.penalty, settings.nTimesDp), penalty: savedSolve.penalty, bHasTime: savedSolve.timeMs > 0 }
                      : null
                  }
                  bDisabled={race !== null && !race.bTurn}
                  bPad={bPad}
                  elPad={elPadSlot}
                  onLastPenalty={setPenalty}
                  onSubmit={(parsed) => {
                    setTimeText(formatResult(parsed.nTimeMs, parsed.penalty, settings.nTimesDp));
                    // As after a manual entry in CubeTime, the penalty bar opens by itself.
                    void saveSolve({ nTimeMs: parsed.nTimeMs, penalty: parsed.penalty, phasesMs: null }).then(() => setActionsVisible(true));
                  }}
                />
              )}
            </div>
          ) : (
            <div className="relative z-10 min-h-0 flex-1" data-testid="timer-stage">
              {/* The scramble area takes its own touches: only the timer field starts an attempt (tester request). */}
              <div className="timer-scramble-area hide-when-active pointer-events-auto absolute inset-x-0 top-0 bottom-[calc(50%+clamp(2rem,8vw,4.5rem)+var(--pb-room,0px))] flex items-center-safe justify-center overflow-hidden" data-testid="scramble-area">
                {!bTimerOnly && scrambleElement}
              </div>
              <div className="absolute inset-x-0 top-1/2 flex -translate-y-1/2 justify-center">{timeElement}</div>
              {pbLine}
              <div className="timer-below absolute inset-x-0 top-[calc(50%+clamp(2rem,8vw,4.5rem)+0.75rem)] flex flex-col items-center gap-3 px-4">
                {belowTime}
              </div>
            </div>
          )}

          {/* BLD: 6 px accuracy strip; other events: 28 px bars around the mean (22 px more). */}
          <footer
            className="timer-footer hide-when-active pointer-events-auto relative z-10 flex flex-col justify-end gap-3 px-4 pb-4"
            style={{ height: nFooterPx }}
          >
            {/* Comp sim: the round's slots below the time take this part (on small phones they met the bars). */}
            {countKind !== "multi" && !bCompsim && !bPad && <RecentAttempts solves={data.solves} bComplete={data.bSolvesComplete} bBld={bBldEvent} />}
            <div className={imageSize === "large" ? "flex flex-col gap-3" : "flex items-end justify-between gap-3"}>
            {bScrambleImage ? (
              <div className={`flex items-center justify-center rounded-xl bg-surface p-2 ${sImageCard}`} data-testid="timer-scramble-image">
                {sShownScramble !== null && (
                  <ErrorBoundary name="Scramble image" bCompact>
                    <ScramblePreview puzzle={sShownPuzzle} scramble={sShownScramble} />
                  </ErrorBoundary>
                )}
              </div>
            ) : (
              // Keeps the stats card on the right; not needed when the stats take the full width.
              !bWideStats && <span />
            )}
            {settings.bShowStatsOnTimer && (
              <div className={`rounded-xl bg-surface ${sStatsCard}`}>
                <ErrorBoundary name="Statistics" bCompact>
                  {/* Session bests need all solves: the card fills once the rest of a large session is read. */}
                  {data.bSolvesComplete && <TimerStats
                    session={session}
                    solves={data.solves}
                    records={records}
                    bWide={bWideStats}
                    nStats={timerStatCount(bScrambleImage)}
                    onCustomise={session && session.type !== "compsim" && countKind !== "multi" ? () => setCustomStats(true) : undefined}
                  />}
                  {session && session.type !== "compsim" && <CustomStatsSheet session={session} nOnTimer={timerStatCount(bScrambleImage)} bOpen={bCustomStats} onClose={() => setCustomStats(false)} />}
                </ErrorBoundary>
              </div>
            )}
            </div>
            <p className="sr-only-live" data-testid="solve-count">
              {data.bSolvesComplete ? `Solves: ${data.solves.length}` : ""}
            </p>
          </footer>
          {bPad && <div ref={setPadSlot} className="typing-pad-slot pointer-events-auto relative z-10" />}
        </div>
        {bTypingMode && !bCompsim && data.bSolvesComplete && <TypingList solves={data.solves} />}

        {bZen && (
          <button
            type="button"
            aria-label="Exit zen mode"
            className="zen-close absolute top-[calc(env(safe-area-inset-top)+12px)] right-4 z-20 flex h-[35px] w-[35px] items-center justify-center rounded-full bg-surface-2 text-muted"
            onClick={() => setZen(false)}
          >
            <CloseIcon />
          </button>
        )}

        {bOldCard && !countKind && <OldScrambleCard old={oldScramble} nDp={settings.nTimesDp} onClose={() => setOldCardId(null)} />}
        {shownRecordNews && <RecordToast news={shownRecordNews} onDismiss={dismissRecordNews} />}
        {/* A goal pop-up waits until the record pop-up is gone. */}
        {goalNews && !shownRecordNews && <GoalToast news={goalNews} onDismiss={dismissGoalNews} />}
        {/* Then the medals. The sync nudge waits for all of them. */}
        {aMedalNews.length > 0 && !shownRecordNews && !goalNews && <MedalToast aMedals={aMedalNews} onDismiss={dismissMedalNews} />}
        {bSyncNudge && !shownRecordNews && !goalNews && aMedalNews.length === 0 && (
          <SyncNudge
            onNotNow={() => {
              markNudgeDismissed();
              setSyncNudge(false);
            }}
            onSyncNow={() => setSyncNudge(false)}
          />
        )}
        <div ref={elLive} className="sr-only-live" aria-live="polite" role="status" />
      </div>

      <Modal sTitle="Unlock scramble?" bOpen={bConfirmUnlock} onClose={() => setConfirmUnlock(false)}>
        <div className="flex justify-end gap-2">
          <button type="button" className="rounded-xl px-4 py-2 font-semibold" onClick={() => setConfirmUnlock(false)}>
            Cancel
          </button>
          <button
            type="button"
            className="rounded-xl bg-accent px-4 py-2 font-semibold text-white"
            onClick={() => {
              setConfirmUnlock(false);
              setLocked(false);
              queue.advance();
            }}
          >
            Unlock!
          </button>
        </div>
      </Modal>
      <Modal sTitle="Resume solve?" bOpen={bConfirmResume} onClose={() => setConfirmResume(false)}>
        <p className="mb-5 text-muted">
          The timer continues from <span className="font-mono text-fg">{savedSolve ? formatMs(savedSolve.timeMs, settings.nTimesDp) : ""}</span> after a 3 second
          countdown. Get your hands ready.
        </p>
        <div className="flex justify-end gap-2">
          <button type="button" className="rounded-xl px-4 py-2 font-semibold" onClick={() => setConfirmResume(false)}>
            Cancel
          </button>
          <button
            type="button"
            className="rounded-xl bg-accent px-4 py-2 font-semibold text-white"
            onClick={() => {
              setConfirmResume(false);
              startResume();
            }}
          >
            Resume
          </button>
        </div>
      </Modal>
      <Modal sTitle="Delete solve?" bOpen={bConfirmDelete} onClose={() => setConfirmDelete(false)}>
        <p className="mb-5 text-muted">Are you sure you want to delete this solve?</p>
        <div className="flex justify-end gap-2">
          <button type="button" className="rounded-xl px-4 py-2 font-semibold" onClick={() => setConfirmDelete(false)}>
            Cancel
          </button>
          <button
            type="button"
            className="rounded-xl bg-holding px-4 py-2 font-semibold text-white"
            onClick={() => {
              setConfirmDelete(false);
              void deleteLast();
            }}
          >
            Delete
          </button>
        </div>
      </Modal>
    </>
  );
}

/** Whether a new best single should bring the sync nudge (every rule of lib/sync/syncNudge.ts). */
async function syncNudgeDue(nSessionSolvesBefore: number): Promise<boolean> {
  const account = getAccount();
  const store = getDataStore();
  const snapshot = store.getSnapshot();
  const nFirstUseAt = Math.min(...[...snapshot.sessions, ...snapshot.deletedSessions].map((s) => s.createdAt));
  const bDue = isSyncNudgeDue({
    state: readNudgeState(),
    nNow: Date.now(),
    bSignInOffered: account.status === "ready" && account.bConfigured && account.user === null,
    bOnline: navigator.onLine,
    bZen: document.documentElement.dataset.zen !== undefined,
    bBest: true,
    nSessionSolvesBefore,
    nFirstUseAt: Number.isFinite(nFirstUseAt) ? nFirstUseAt : 0,
    nBackupReminderAt: getSettings().nBackupReminderAt,
  });
  if (!bDue) return false;
  const nTotal = Object.values(await store.getSolveCounts()).reduce((n, nCount) => n + nCount, 0);
  return nTotal >= N_NUDGE_MIN_SOLVES;
}

/**
 * The record pop-up of a new solve: its single and the WCA average it completes, or null. Times under the own
 * PR are common for many (every one gets the crown): they only pop up when they are also the session's best.
 */
function recordNewsFor(solve: Solve, aNewestFirst: readonly Solve[], bCompsim: boolean, records: RegionRecords | null, nTimesDp: 2 | 3, bBestSingle: boolean): RecordNews | null {
  if (!records) return null;
  const aEvent = aNewestFirst.filter((s) => s.event === solve.event);
  // Comp sim: only a finished round is an average; elsewhere the newest Ao5 / Mo3 of the event.
  const round = bCompsim ? (buildRounds(aNewestFirst)[0] ?? null) : null;
  const aAverageOf = bCompsim ? (round && round.nResultMs !== null && round.solves.some((s) => s.id === solve.id) ? [...round.solves].reverse() : []) : aEvent;
  const average = averageValue(aAverageOf, solve.event);
  const isBestAverage = () =>
    average !== null &&
    getDataStore().getSnapshot().bSolvesComplete &&
    (bCompsim ? buildRounds(aNewestFirst).every((r) => r.nResultMs === null || r.nResultMs >= average.nMs - 1e-6) : isBestWcaAverage(aEvent, solve.event, average.nMs));
  const aHits = recordHits(singleValue(solve), average?.nValue ?? null, records, solve.event).filter((hit) => hit.tier !== "pr" || (hit.kind === "single" ? bBestSingle : isBestAverage()));
  if (aHits.length === 0) return null;
  const precision = precisionFor(solve.event, nTimesDp);
  return {
    sId: solve.id,
    aHits,
    shown: { single: solveText(solve, precision), ...(average ? { average: formatStat(average.nMs, precision) } : {}) },
    records,
    sEvent: solve.event,
  };
}
