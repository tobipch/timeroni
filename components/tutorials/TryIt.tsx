"use client";
import { useEffect, useReducer, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { CheckIcon } from "@/components/Icons";
import { getSettings } from "@/lib/settings/settings";
import { initialTimerState, transition, type TimerConfig, type TimerEvent, type TimerState } from "@/lib/timer/machine";
import { classifySwipe, type SwipeDirection } from "@/lib/timer/gesture";
import type { TryId } from "@/lib/tutorials/content";
import { N_SCENE_H, N_SCENE_W, Pill, QuickSwitchTiles, Scramble, Tabs, Time, fmtSeconds, tabX } from "./scenes";

/** A practice field: the real gesture on a small timer screen. Nothing is saved anywhere. */
function Field({ children, onPointerDown, onPointerUp, onPointerCancel, onPointerMove, sLabel }: {
  children: ReactNode;
  sLabel: string;
  onPointerDown?: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerUp?: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerCancel?: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerMove?: (e: ReactPointerEvent<HTMLDivElement>) => void;
}) {
  return (
    <div
      aria-label={sLabel}
      data-testid="try-field"
      className="relative mx-auto touch-none overflow-hidden rounded-[22px] border-2 border-accent bg-bg text-fg select-none"
      style={{ width: N_SCENE_W, height: N_SCENE_H }}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onPointerMove={onPointerMove}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
      <span className="absolute inset-x-0 top-[96px] text-center text-[12px] text-muted">Practice field, nothing is saved</span>
    </div>
  );
}

/** Practice with the real timer machine (hold time from the settings). */
function useMachine(nPhases: number) {
  const config: TimerConfig = { nHoldMs: getSettings().nHoldMs, bInspection: false, nPhases };
  const configRef = useRef(config);
  const [state, dispatch] = useReducer((s: TimerState, e: TimerEvent) => transition(s, e, configRef.current), initialTimerState);
  const [nNow, setNow] = useState(0);
  useEffect(() => {
    let nFrame = requestAnimationFrame(function step(nT) {
      setNow(nT);
      dispatch({ type: "tick", t: nT });
      nFrame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(nFrame);
  }, []);
  const handlers = {
    onPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => dispatch({ type: "press", t: e.timeStamp, id: `p:${e.pointerId}` }),
    onPointerUp: (e: ReactPointerEvent<HTMLDivElement>) => dispatch({ type: "release", t: e.timeStamp, id: `p:${e.pointerId}` }),
    onPointerCancel: (e: ReactPointerEvent<HTMLDivElement>) => dispatch({ type: "cancel", id: `p:${e.pointerId}` }),
  };
  return { state, nNow, handlers };
}

function machineTime(state: TimerState, nNow: number): { sText: string; sColor?: string } {
  switch (state.phase) {
    case "holding":
      return { sText: "0.000", sColor: "var(--color-holding)" };
    case "ready":
      return { sText: "0.000", sColor: "var(--color-ready)" };
    case "running":
      return { sText: fmtSeconds(nNow - state.nStart) };
    case "stopped":
    case "result":
      return { sText: fmtSeconds(state.result.nTimeMs) };
    default:
      return { sText: "0.000" };
  }
}

function TryStart({ onDone }: { onDone: () => void }) {
  const { state, nNow, handlers } = useMachine(1);
  const bDone = state.phase === "result" || state.phase === "stopped";
  useEffect(() => {
    if (bDone) onDone();
  }, [bDone, onDone]);
  const time = machineTime(state, nNow);
  return (
    <Field sLabel="Practice field: hold, let go, tap to stop" {...handlers}>
      <Pill />
      <Time sText={time.sText} sColor={time.sColor} />
      <Tabs />
    </Field>
  );
}

function TryMultiphase({ onDone }: { onDone: () => void }) {
  const { state, nNow, handlers } = useMachine(3);
  const bDone = state.phase === "result" || state.phase === "stopped";
  useEffect(() => {
    if (bDone) onDone();
  }, [bDone, onDone]);
  const time = machineTime(state, nNow);
  const aSplits = state.phase === "running" ? [...state.splits] : bDone ? (state.result.phasesMs ?? []) : [];
  const nStart = state.phase === "running" ? state.nStart : 0;
  const aCumulative = state.phase === "running" ? aSplits.map((n) => n - nStart) : aSplits;
  return (
    <Field sLabel="Practice field: start, then tap three times" {...handlers}>
      <Pill sName="Multiphase" />
      <Scramble sText="PHASES: 3" />
      <Time sText={time.sText} sColor={time.sColor} />
      <div className="absolute inset-x-0 top-[220px] text-center font-mono text-[12px] leading-relaxed text-muted">
        {aCumulative.map((n, i) => (
          <div key={i}>
            {i + 1}&nbsp;&nbsp;+{fmtSeconds(n - (i === 0 ? 0 : (aCumulative[i - 1] ?? 0)))}
          </div>
        ))}
      </div>
      <Tabs />
    </Field>
  );
}

/** Tracks one finger's movement and reports a swipe at release (two fingers: onTwoFingers). */
function useSwipe(onSwipe: (d: SwipeDirection) => void, onTwoFingers?: () => void) {
  const starts = useRef(new Map<number, { nX: number; nY: number; nT: number }>());
  const nFingers = useRef(0);
  return {
    onPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => {
      starts.current.set(e.pointerId, { nX: e.clientX, nY: e.clientY, nT: e.timeStamp });
      nFingers.current = Math.max(nFingers.current, starts.current.size);
    },
    onPointerUp: (e: ReactPointerEvent<HTMLDivElement>) => {
      const start = starts.current.get(e.pointerId);
      starts.current.delete(e.pointerId);
      if (!start) return;
      if (nFingers.current >= 2) {
        if (starts.current.size === 0) {
          nFingers.current = 0;
          if (e.timeStamp - start.nT < 600) onTwoFingers?.();
        }
        return;
      }
      nFingers.current = 0;
      const direction = classifySwipe(e.clientX - start.nX, e.clientY - start.nY);
      if (direction) onSwipe(direction);
    },
    onPointerCancel: (e: ReactPointerEvent<HTMLDivElement>) => {
      starts.current.delete(e.pointerId);
      if (starts.current.size === 0) nFingers.current = 0;
    },
  };
}

function Checklist({ aItems }: { aItems: readonly [string, boolean][] }) {
  return (
    <ul className="absolute inset-x-6 top-[236px] flex flex-col gap-1.5 text-[13px]">
      {aItems.map(([s, b]) => (
        <li key={s} className={`flex items-center gap-2 ${b ? "text-ready" : "text-muted"}`}>
          <span className={`flex h-4 w-4 items-center justify-center rounded-full border ${b ? "border-ready" : "border-muted"}`}>{b && <CheckIcon width="10" height="10" />}</span>
          {s}
        </li>
      ))}
    </ul>
  );
}

function TrySwipe({ onDone }: { onDone: () => void }) {
  const [bLeft, setLeft] = useState(false);
  const [bRight, setRight] = useState(false);
  const [nScramble, setScramble] = useState(0);
  const [nDeleted, setDeleted] = useState(0);
  const handlers = useSwipe((d) => {
    if (d === "left") {
      setLeft(true);
      setDeleted((n) => n + 1);
    }
    if (d === "right") {
      setRight(true);
      setScramble((n) => n + 1);
    }
  });
  useEffect(() => {
    if (bLeft && bRight) onDone();
  }, [bLeft, bRight, onDone]);
  const aScrambles = ["R2 U' F2 D L2 B2 U2 R' F D2", "F' L2 U B2 R2 D' F2 U2 L' B", "D2 B' R2 U F2 L' D R2 B2 U'"];
  const aTimes = ["11.482", "12.031", "10.954", "13.207"];
  return (
    <Field sLabel="Practice field: swipe left and right" {...handlers}>
      <Pill />
      <Scramble sText={aScrambles[nScramble % aScrambles.length]} />
      <Time sText={aTimes[nDeleted % aTimes.length] ?? ""} nTop={150} />
      <Checklist aItems={[["Swipe left: delete", bLeft], ["Swipe right: new scramble", bRight]]} />
      <Tabs />
    </Field>
  );
}

function TryPenalty({ onDone }: { onDone: () => void }) {
  const [bBar, setBar] = useState(false);
  const [sPenalty, setPenalty] = useState<"" | "+2" | "DNF">("");
  const [bPicked, setPicked] = useState(false);
  const [bTwo, setTwo] = useState(false);
  const handlers = useSwipe(
    (d) => {
      if (d === "down") setBar(true);
      if (d === "up") setBar(false);
    },
    () => {
      setTwo(true);
      setPenalty((s) => (s === "DNF" ? "" : "DNF"));
    },
  );
  useEffect(() => {
    if (bPicked && bTwo) onDone();
  }, [bPicked, bTwo, onDone]);
  const pick = (s: "" | "+2" | "DNF") => {
    setPenalty(s);
    setPicked(true);
    setBar(false);
  };
  return (
    <Field sLabel="Practice field: swipe down for penalties, tap with two fingers for DNF" {...handlers}>
      <Pill />
      <Time sText={sPenalty === "DNF" ? "DNF" : sPenalty === "+2" ? "13.482+" : "11.482"} nTop={130} />
      {bBar && (
        <div className="absolute inset-x-7 top-[186px] flex h-10 items-center justify-around rounded-full bg-surface text-[13px] font-bold" onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}>
          <button type="button" className="px-2 py-1" onClick={() => pick("+2")}>+2</button>
          <button type="button" className="px-2 py-1" onClick={() => pick("DNF")}>DNF</button>
          <button type="button" className="px-2 py-1" onClick={() => pick("")}>OK</button>
        </div>
      )}
      <Checklist aItems={[["Swipe down, pick +2 or DNF", bPicked], ["Tap with two fingers", bTwo]]} />
      <Tabs />
    </Field>
  );
}

function TryQuickSwitch({ onDone }: { onDone: () => void }) {
  const [bOpen, setOpen] = useState(false);
  const [sActive, setActive] = useState("3x3 Daily");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const nTab = tabX(3);
  const pick = (s: string) => {
    setActive(s);
    setOpen(false);
    onDone();
  };
  return (
    <Field sLabel="Practice field: hold the Sessions tab, then pick a session">
      <Pill sName={sActive} />
      <Time sText="0.000" nTop={150} />
      {bOpen && <div className="absolute inset-0 bg-black/35 backdrop-blur-[3px]" onClick={() => setOpen(false)} />}
      {bOpen && (
        <QuickSwitchTiles
          sActive={sActive}
          onPick={pick}
        />
      )}
      <Tabs />
      <button
        type="button"
        aria-label="Sessions tab"
        className="absolute bottom-1 h-[38px] w-[48px] touch-none rounded-lg"
        style={{ left: nTab - 24 }}
        onPointerDown={() => {
          timer.current = setTimeout(() => setOpen(true), 300);
        }}
        onPointerUp={(e) => {
          if (timer.current) clearTimeout(timer.current);
          // Slid onto a session: letting go picks it.
          const sSession = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-session]")?.dataset.session;
          if (bOpen && sSession) pick(sSession);
        }}
        onPointerLeave={() => {
          if (timer.current) clearTimeout(timer.current);
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          setOpen(true);
        }}
      />
    </Field>
  );
}

const M_TRY: Record<TryId, { sTask: string; Field: (props: { onDone: () => void }) => ReactNode }> = {
  start: { sTask: "Hold until the time turns green, let go, then tap to stop.", Field: TryStart },
  swipe: { sTask: "Swipe left on the screen, then swipe right.", Field: TrySwipe },
  penalty: { sTask: "Swipe down and pick a penalty. Then tap with two fingers at once.", Field: TryPenalty },
  quickSwitch: { sTask: "Hold the Sessions tab (the list icon), slide onto a session and let go. Or tap one.", Field: TryQuickSwitch },
  multiphase: { sTask: "Start the timer, then tap three times: each tap ends a phase.", Field: TryMultiphase },
};

export function tryTask(id: TryId): string {
  return M_TRY[id].sTask;
}

export function TryField({ id, onDone }: { id: TryId; onDone: () => void }) {
  const { Field: Content } = M_TRY[id];
  return <Content onDone={onDone} />;
}
