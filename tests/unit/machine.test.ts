import { describe, expect, it } from "vitest";
import {
  initialTimerState,
  N_RESUME_COUNTDOWN_MS,
  inspectionStartOf,
  transition,
  type TimerConfig,
  type TimerEvent,
  type TimerState,
} from "@/lib/timer/machine";

const cfg: TimerConfig = { nHoldMs: 300, bInspection: false, nPhases: 1 };
const cfgInsp: TimerConfig = { nHoldMs: 300, bInspection: true, nPhases: 1 };

const press = (t: number, id = "a"): TimerEvent => ({ type: "press", t, id });
const release = (t: number, id = "a"): TimerEvent => ({ type: "release", t, id });
const cancel = (id = "a"): TimerEvent => ({ type: "cancel", id });
const tick = (t: number): TimerEvent => ({ type: "tick", t });
const blur: TimerEvent = { type: "blur" };
const reset: TimerEvent = { type: "reset" };

function run(events: TimerEvent[], config = cfg, start: TimerState = initialTimerState): TimerState {
  return events.reduce((s, e) => transition(s, e, config), start);
}

// Representative states for the per-state tests.
const sIdle = initialTimerState;
const sHolding = run([press(1000)]);
const sReady = run([press(1000), tick(1300)]);
const sRunning = run([press(1000), tick(1300), release(1400)]);
const sStopped = run([press(1000), tick(1300), release(1400), press(11400)]);
const sResult = run([press(1000), tick(1300), release(1400), press(11400), release(11500)]);
const sInspecting = run([press(-100), release(0)], cfgInsp);

describe("happy path without inspection", () => {
  it("idle -> holding -> ready -> running -> stopped -> result", () => {
    expect(sHolding).toEqual({ phase: "holding", pointers: ["a"], nHoldStart: 1000, nInspectionStart: null });
    expect(sReady).toEqual({ phase: "ready", pointers: ["a"], nInspectionStart: null });
    expect(sRunning).toEqual({ phase: "running", pointers: [], nStart: 1400, inspectionPenalty: "none", splits: [] });
    expect(sStopped).toEqual({
      phase: "stopped",
      pointers: ["a"],
      result: { nTimeMs: 10000, penalty: "none", nStartTs: 1400, nStopTs: 11400, phasesMs: null },
    });
    expect(sResult.phase).toBe("result");
    expect(sResult.pointers).toEqual([]);
  });

  it("result = stop timestamp minus start timestamp, truncated to whole ms", () => {
    const s = run([press(0), tick(300), release(1000.4), press(13345.99)]);
    expect(s.phase === "stopped" && s.result.nTimeMs).toBe(12345);
    const s2 = run([press(0), tick(300), release(500), press(500 + 9999)]);
    expect(s2.phase === "stopped" && s2.result.nTimeMs).toBe(9999);
  });

  it("results from 10 minutes keep their milliseconds", () => {
    const s = run([press(0), tick(300), release(1000), press(1000 + 600_990)]);
    expect(s.phase === "stopped" && s.result.nTimeMs).toBe(600_990);
  });

  it("a stop timestamp before the start yields 0, never negative", () => {
    const s = run([press(0), tick(300), release(1000), press(999)]);
    expect(s.phase === "stopped" && s.result.nTimeMs).toBe(0);
  });

  it("a new attempt can start from result", () => {
    const s = transition(sResult, press(20000), cfg);
    expect(s).toEqual({ phase: "holding", pointers: ["a"], nHoldStart: 20000, nInspectionStart: null });
  });
});

describe("idle", () => {
  it("press with hold time 0 goes straight to ready", () => {
    expect(transition(sIdle, press(5), { nHoldMs: 0, bInspection: false, nPhases: 1 })).toEqual({
      phase: "ready",
      pointers: ["a"],
      nInspectionStart: null,
    });
  });
  it("press with inspection enabled arms it; the release starts inspection (as CubeTime)", () => {
    const sArmed = transition(sIdle, press(5), cfgInsp);
    expect(sArmed).toEqual({ phase: "idle", pointers: ["a"], bArmed: true });
    expect(transition(sArmed, release(900), cfgInsp)).toEqual({ phase: "inspecting", pointers: [], nInspectionStart: 900 });
  });
  it("a cancel, a blur or a second finger disarms: no inspection", () => {
    const sArmed = transition(sIdle, press(5), cfgInsp);
    expect(transition(sArmed, cancel(), cfgInsp)).toEqual({ phase: "idle", pointers: [] });
    expect(transition(sArmed, blur, cfgInsp)).toEqual({ phase: "idle", pointers: [] });
    const sTwo = transition(sArmed, press(10, "b"), cfgInsp);
    expect(sTwo).toEqual({ phase: "idle", pointers: ["a", "b"] });
    expect(run([release(20, "b"), release(30)], cfgInsp, sTwo)).toEqual({ phase: "idle", pointers: [] });
  });
  it("arming also works from a result", () => {
    const sResultInsp: TimerState = { phase: "result", pointers: [], result: { nTimeMs: 1, penalty: "none", nStartTs: 0, nStopTs: 1, phasesMs: null } };
    expect(run([press(5), release(50)], cfgInsp, sResultInsp)).toEqual({ phase: "inspecting", pointers: [], nInspectionStart: 50 });
  });
  it("ignores tick, unknown release/cancel, blur and reset", () => {
    for (const e of [tick(1), release(1, "x"), cancel("x"), blur, reset]) expect(transition(sIdle, e, cfg)).toBe(sIdle);
  });
  it("press while another pointer is still down only tracks it", () => {
    const sGuarded: TimerState = { phase: "idle", pointers: ["a"] };
    expect(transition(sGuarded, press(1, "b"), cfg)).toEqual({ phase: "idle", pointers: ["a", "b"] });
    expect(transition(sGuarded, press(1, "a"), cfg)).toEqual({ phase: "idle", pointers: ["a"] });
    expect(transition(sGuarded, release(1, "a"), cfg)).toEqual({ phase: "idle", pointers: [] });
    expect(transition(sGuarded, cancel("a"), cfg)).toEqual({ phase: "idle", pointers: [] });
    expect(transition(sGuarded, blur, cfg)).toEqual({ phase: "idle", pointers: [] });
    expect(transition(sGuarded, reset, cfg)).toEqual(initialTimerState);
  });
});

describe("holding", () => {
  it("tick before hold time stays holding", () => {
    expect(transition(sHolding, tick(1299), cfg)).toBe(sHolding);
  });
  it("tick exactly at hold time becomes ready", () => {
    expect(transition(sHolding, tick(1300), cfg).phase).toBe("ready");
  });
  it("release too early returns to idle without starting", () => {
    expect(transition(sHolding, release(1299), cfg)).toEqual({ phase: "idle", pointers: [] });
  });
  it("release after hold time starts even if the tick was late", () => {
    expect(transition(sHolding, release(1300), cfg)).toEqual({
      phase: "running",
      pointers: [],
      nStart: 1300,
      inspectionPenalty: "none",
      splits: [],
    });
  });
  it("second finger aborts the hold and arms the guard", () => {
    const s = transition(sHolding, press(1100, "b"), cfg);
    expect(s).toEqual({ phase: "idle", pointers: ["a", "b"] });
    // Lifting one finger does not start anything; the next press needs all fingers up.
    const s2 = run([release(1200, "a"), press(1300, "c")], cfg, s);
    expect(s2).toEqual({ phase: "idle", pointers: ["b", "c"] });
  });
  it("cancel aborts the hold", () => {
    expect(transition(sHolding, cancel(), cfg)).toEqual({ phase: "idle", pointers: [] });
  });
  it("blur aborts the hold", () => {
    expect(transition(sHolding, blur, cfg)).toEqual({ phase: "idle", pointers: [] });
  });
  it("reset aborts the hold", () => {
    expect(transition(sHolding, reset, cfg)).toEqual(initialTimerState);
  });
  it("ignores release/cancel of an unknown pointer", () => {
    expect(transition(sHolding, release(2000, "x"), cfg)).toBe(sHolding);
    expect(transition(sHolding, cancel("x"), cfg)).toBe(sHolding);
  });
  it("holds with hold time 1000 ms", () => {
    const c = { nHoldMs: 1000, bInspection: false, nPhases: 1 };
    const s = transition(initialTimerState, press(0), c);
    expect(transition(s, tick(999), c).phase).toBe("holding");
    expect(transition(s, tick(1000), c).phase).toBe("ready");
    expect(transition(s, release(999), c).phase).toBe("idle");
  });
});

describe("ready", () => {
  it("release starts the timer at the release timestamp", () => {
    expect(transition(sReady, release(1500.5), cfg)).toEqual({
      phase: "running",
      pointers: [],
      nStart: 1500.5,
      inspectionPenalty: "none",
      splits: [],
    });
  });
  it("second finger aborts", () => {
    expect(transition(sReady, press(1400, "b"), cfg)).toEqual({ phase: "idle", pointers: ["a", "b"] });
  });
  it("cancel, blur and reset abort", () => {
    expect(transition(sReady, cancel(), cfg)).toEqual({ phase: "idle", pointers: [] });
    expect(transition(sReady, blur, cfg)).toEqual({ phase: "idle", pointers: [] });
    expect(transition(sReady, reset, cfg)).toEqual(initialTimerState);
  });
  it("ignores tick and unknown pointers", () => {
    expect(transition(sReady, tick(99999), cfg)).toBe(sReady);
    expect(transition(sReady, release(1400, "x"), cfg)).toBe(sReady);
    expect(transition(sReady, cancel("x"), cfg)).toBe(sReady);
  });
});

describe("running", () => {
  it("any new pointer stops immediately on press", () => {
    const s = transition(sRunning, press(5000, "k:KeyA"), cfg);
    expect(s.phase).toBe("stopped");
    expect(s.pointers).toEqual(["k:KeyA"]);
  });
  it("ignores tick, reset, release, cancel and blur without pointers", () => {
    for (const e of [tick(5000), reset, release(5000, "x"), cancel("x"), blur]) {
      expect(transition(sRunning, e, cfg)).toBe(sRunning);
    }
  });
  it("tracks and drops pointers that were down at the start", () => {
    const sWithPointer: TimerState = { phase: "running", pointers: ["z"], nStart: 0, inspectionPenalty: "none", splits: [] };
    expect(transition(sWithPointer, release(5, "z"), cfg)).toEqual({ ...sWithPointer, pointers: [] });
    expect(transition(sWithPointer, cancel("z"), cfg)).toEqual({ ...sWithPointer, pointers: [] });
    expect(transition(sWithPointer, blur, cfg)).toEqual({ ...sWithPointer, pointers: [] });
  });
});

describe("stopped (stop guard)", () => {
  it("does not start a new hold while the finger is still down", () => {
    expect(transition(sStopped, tick(99999), cfg)).toBe(sStopped);
    expect(transition(sStopped, reset, cfg)).toBe(sStopped);
    const s = transition(sStopped, press(11450, "b"), cfg);
    expect(s.phase).toBe("stopped");
    expect(s.pointers).toEqual(["a", "b"]);
    expect(transition(s, release(11500, "a"), cfg).phase).toBe("stopped");
    expect(run([release(11500, "a"), release(11600, "b")], cfg, s).phase).toBe("result");
  });
  it("same pointer pressed twice is tracked once", () => {
    expect(transition(sStopped, press(11450, "a"), cfg).pointers).toEqual(["a"]);
  });
  it("cancel releases the guard", () => {
    expect(transition(sStopped, cancel(), cfg).phase).toBe("result");
  });
  it("blur releases the guard", () => {
    expect(transition(sStopped, blur, cfg)).toEqual({ phase: "result", pointers: [], result: sStopped.phase === "stopped" ? sStopped.result : null });
  });
  it("ignores unknown pointers", () => {
    expect(transition(sStopped, release(1, "x"), cfg)).toBe(sStopped);
  });
});

describe("result", () => {
  it("keeps the result until the next attempt and supports reset", () => {
    for (const e of [tick(1), release(1, "x"), cancel("x"), blur]) expect(transition(sResult, e, cfg)).toBe(sResult);
    expect(transition(sResult, reset, cfg)).toEqual(initialTimerState);
  });
});

describe("inspection", () => {
  it("first tap starts inspection, release keeps inspecting", () => {
    expect(sInspecting).toEqual({ phase: "inspecting", pointers: [], nInspectionStart: 0 });
  });
  it("press during inspection starts the hold; aborted hold returns to inspecting", () => {
    const sHold = transition(sInspecting, press(3000), cfgInsp);
    expect(sHold).toEqual({ phase: "holding", pointers: ["a"], nHoldStart: 3000, nInspectionStart: 0 });
    expect(transition(sHold, release(3100), cfgInsp)).toEqual({ phase: "inspecting", pointers: [], nInspectionStart: 0 });
    expect(transition(sHold, cancel(), cfgInsp)).toEqual({ phase: "inspecting", pointers: [], nInspectionStart: 0 });
    expect(transition(sHold, press(3100, "b"), cfgInsp)).toEqual({
      phase: "inspecting",
      pointers: ["a", "b"],
      nInspectionStart: 0,
    });
    expect(transition(sHold, blur, cfgInsp)).toEqual({ phase: "inspecting", pointers: [], nInspectionStart: 0 });
    expect(transition(sHold, reset, cfgInsp)).toEqual(initialTimerState);
  });
  it("ready during inspection aborts back to inspecting", () => {
    const sRdy = run([press(3000), tick(3300)], cfgInsp, sInspecting);
    expect(sRdy.phase).toBe("ready");
    expect(transition(sRdy, cancel(), cfgInsp)).toEqual({ phase: "inspecting", pointers: [], nInspectionStart: 0 });
    expect(transition(sRdy, blur, cfgInsp)).toEqual({ phase: "inspecting", pointers: [], nInspectionStart: 0 });
    expect(transition(sRdy, press(3400, "b"), cfgInsp).phase).toBe("inspecting");
  });
  it("inspection ignores unknown pointers and tracks extra pointers while one is down", () => {
    const sDown: TimerState = { phase: "inspecting", pointers: ["a"], nInspectionStart: 0 };
    expect(transition(sDown, press(50, "b"), cfgInsp)).toEqual({ phase: "inspecting", pointers: ["a", "b"], nInspectionStart: 0 });
    expect(transition(sDown, cancel(), cfgInsp)).toEqual({ phase: "inspecting", pointers: [], nInspectionStart: 0 });
    expect(transition(sDown, blur, cfgInsp)).toEqual({ phase: "inspecting", pointers: [], nInspectionStart: 0 });
    expect(transition(sInspecting, release(1, "x"), cfgInsp)).toBe(sInspecting);
    expect(transition(sInspecting, blur, cfgInsp)).toBe(sInspecting);
    expect(transition(sInspecting, tick(17000), cfgInsp)).toBe(sInspecting);
    expect(transition(sInspecting, reset, cfgInsp)).toEqual(initialTimerState);
  });

  function startAfter(nElapsed: number): TimerState {
    return run([press(nElapsed - 400), release(nElapsed)], cfgInsp, sInspecting);
  }
  it.each([
    [15000, "none"],
    [15001, "plus2"],
    [15010, "plus2"],
    [17000, "plus2"],
  ] as const)("start after %i ms of inspection -> penalty %s", (nElapsed, penalty) => {
    const s = startAfter(nElapsed);
    expect(s.phase === "running" && s.inspectionPenalty).toBe(penalty);
    const sStop = transition(s, press(nElapsed + 9000, "b"), cfgInsp);
    expect(sStop.phase === "stopped" && sStop.result).toEqual({
      nTimeMs: 9000,
      penalty,
      nStartTs: nElapsed,
      nStopTs: nElapsed + 9000,
      phasesMs: null,
    });
  });
  it("start after 17.01 s of inspection is a DNF", () => {
    expect(startAfter(17010)).toEqual({
      phase: "result",
      pointers: [],
      result: { nTimeMs: 0, penalty: "dnf", nStartTs: 0, nStopTs: 0, phasesMs: null },
    });
  });
  it("tick beyond 17 s ends the attempt as DNF in every inspection state", () => {
    expect(transition(sInspecting, tick(17001), cfgInsp).phase).toBe("result");
    const sHold = transition(sInspecting, press(16900), cfgInsp);
    const sDnf = transition(sHold, tick(17001), cfgInsp);
    // A finger is still down: stop guard until it lifts.
    expect(sDnf.phase).toBe("stopped");
    expect(transition(sDnf, release(17100), cfgInsp).phase).toBe("result");
    const sRdy = run([press(16000), tick(16300)], cfgInsp, sInspecting);
    expect(transition(sRdy, tick(17001), cfgInsp).phase).toBe("stopped");
  });
  it("press beyond 17 s ends the attempt as DNF", () => {
    expect(transition(sInspecting, press(17001), cfgInsp)).toEqual({
      phase: "stopped",
      pointers: ["a"],
      result: { nTimeMs: 0, penalty: "dnf", nStartTs: 0, nStopTs: 0, phasesMs: null },
    });
  });
});

describe("multiphase", () => {
  const cfg3: TimerConfig = { nHoldMs: 300, bInspection: false, nPhases: 3 };
  const sRun3 = run([press(0), tick(300), release(1000)], cfg3);

  it("each press before the last phase records a split and keeps running", () => {
    const s1 = transition(sRun3, press(5000.7, "a"), cfg3);
    expect(s1).toEqual({ phase: "running", pointers: ["a"], nStart: 1000, inspectionPenalty: "none", splits: [5000.7] });
    const s2 = run([release(5100, "a"), press(9000, "a")], cfg3, s1);
    expect(s2.phase).toBe("running");
    expect(s2.phase === "running" && s2.splits).toEqual([5000.7, 9000]);
  });
  it("the last press stops with cumulative truncated phases", () => {
    const s = run([press(5000.7, "a"), release(5100, "a"), press(9000.4, "b"), release(9100, "b"), press(13345.9, "c")], cfg3, sRun3);
    expect(s).toEqual({
      phase: "stopped",
      pointers: ["c"],
      result: { nTimeMs: 12345, penalty: "none", nStartTs: 1000, nStopTs: 13345.9, phasesMs: [4000, 8000, 12345] },
    });
  });
  it("after a split, a second finger or a press within 300 ms does not end the next phase", () => {
    const cfg2: TimerConfig = { ...cfg3, nPhases: 2 };
    const sSplit = run([press(0), tick(300), release(1000), press(3000, "a")], cfg2);
    // Second hand while the first is still down: ignored, timer keeps running.
    const sTwoHands = run([press(3010, "b")], cfg2, sSplit);
    expect(sTwoHands.phase === "running" && sTwoHands.splits).toEqual([3000]);
    // Bounce: lifted and pressed again 120 ms after the split: ignored too.
    const sBounce = run([release(3050, "a"), release(3060, "b"), press(3120, "a")], cfg2, sTwoHands);
    expect(sBounce.phase).toBe("running");
    // A real stop after the guard: counts.
    const sStop = run([release(3200, "a"), press(8000, "a")], cfg2, sBounce);
    expect(sStop.phase === "stopped" && sStop.result.phasesMs).toEqual([2000, 7000]);
  });
  it("two phases: one split, then stop", () => {
    const cfg2: TimerConfig = { ...cfg3, nPhases: 2 };
    const s = run([press(0), tick(300), release(1000), press(3000), release(3100), press(6000)], cfg2);
    expect(s.phase === "stopped" && s.result.phasesMs).toEqual([2000, 5000]);
  });
});

describe("helpers", () => {
  it("inspectionStartOf", () => {
    expect(inspectionStartOf(sInspecting)).toBe(0);
    expect(inspectionStartOf(transition(sInspecting, press(1000), cfgInsp))).toBe(0);
    expect(inspectionStartOf(sHolding)).toBeNull();
    expect(inspectionStartOf(sIdle)).toBeNull();
  });
});

describe("resume (countdown, then the timer runs on)", () => {
  const resume = (t: number, nTimeMs = 72483, penalty: "none" | "plus2" | "dnf" = "none"): TimerEvent => ({ type: "resume", t, nTimeMs, penalty });

  it("counts down from rest and runs on from the stopped time, even with a late tick", () => {
    const sCountdown = run([resume(20000)], cfg, sResult);
    expect(sCountdown).toEqual({ phase: "countdown", pointers: [], nCountdownStart: 20000, nTimeMs: 72483, penalty: "none" });
    expect(run([tick(22999)], cfg, sCountdown).phase).toBe("countdown");
    const sRun = run([tick(N_RESUME_COUNTDOWN_MS + 20500)], cfg, sCountdown);
    expect(sRun).toEqual({ phase: "running", pointers: [], nStart: 23000 - 72483, inspectionPenalty: "none", splits: [] });
    const sDone = run([press(30000), release(30100)], cfg, sRun);
    expect(sDone.phase === "result" && sDone.result.nTimeMs).toBe(72483 + 7000);
  });

  it("keeps the penalty and also works from idle (after a reload)", () => {
    const sRun = run([resume(0, 5000, "plus2"), tick(3000), press(4000)], cfg, sIdle);
    expect(sRun.phase === "stopped" && sRun.result).toMatchObject({ nTimeMs: 6000, penalty: "plus2" });
  });

  it("a press cancels the countdown; Escape too", () => {
    const sCancelled = run([resume(0), press(1000)], cfg, sResult);
    expect(sCancelled).toEqual({ phase: "idle", pointers: ["a"] });
    expect(run([release(1100)], cfg, sCancelled)).toEqual({ phase: "idle", pointers: [] });
    expect(run([resume(0), reset], cfg, sResult)).toBe(initialTimerState);
  });

  it("is ignored mid-attempt, with a finger down, without a time and in multiphase", () => {
    for (const s of [sHolding, sReady, sRunning, sStopped, sInspecting]) expect(run([resume(0)], cfg, s)).toBe(s);
    const sDown = run([press(0)], cfgInsp, sResult);
    expect(run([resume(10)], cfgInsp, sDown)).toBe(sDown);
    expect(run([resume(0, 0)], cfg, sResult)).toBe(sResult);
    expect(run([resume(0)], { ...cfg, nPhases: 2 }, sResult)).toBe(sResult);
  });

  it("ignores other events in the countdown", () => {
    const sCountdown = run([resume(0)], cfg, sResult);
    expect(run([resume(10)], cfg, sCountdown)).toBe(sCountdown);
    expect(run([blur], cfg, sCountdown)).toBe(sCountdown);
    expect(run([cancel("z")], cfg, sCountdown)).toBe(sCountdown);
  });
});
