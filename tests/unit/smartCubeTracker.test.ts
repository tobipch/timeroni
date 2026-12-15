import { describe, expect, it } from "vitest";
import { applyFaceTurn, solvedState } from "@/lib/scramble/subsets";
import { initialTimerState, transition, type TimerConfig, type TimerEvent, type TimerState } from "@/lib/timer/machine";
import {
  formatTurn,
  initialTrack,
  parseCubeMove,
  planScramble,
  sameState,
  setScramble,
  syncSolved,
  syncUnsolved,
  trackView,
  turn,
  N_MAX_WRONG,
  type FaceTurn,
  type TrackEvent,
  type TrackState,
} from "@/lib/smartcube/tracker";

const finalState = (s: string) => planScramble(s)!.aStates.at(-1)!;

function apply(state: TrackState, sMoves: string): { state: TrackState; aEvents: TrackEvent[] } {
  const aEvents: TrackEvent[] = [];
  for (const sMove of sMoves.split(" ").filter(Boolean)) {
    const move = parseCubeMove(sMove)!;
    // The cube reports quarter turns only.
    const aQuarter: FaceTurn[] = move.n === 2 ? [{ face: move.face, n: 1 }, { face: move.face, n: 1 }] : [move];
    for (const q of aQuarter) {
      const r = turn(state, q);
      state = r.state;
      if (r.event) aEvents.push(r.event);
    }
  }
  return { state, aEvents };
}

const ready = (sScramble: string) => setScramble(syncSolved(initialTrack()), sScramble);

describe("planScramble", () => {
  it("rejects moves a 3x3 cannot make", () => {
    expect(planScramble("R U 3Rw")).toBeNull();
    expect(planScramble("R++")).toBeNull();
  });

  it("turns rotations into a relabelling of the faces", () => {
    expect(sameState(finalState("x R"), finalState("R"))).toBe(true);
    expect(sameState(finalState("x U"), finalState("F"))).toBe(true);
    expect(sameState(finalState("y R"), finalState("B"))).toBe(true);
    expect(sameState(finalState("z U"), finalState("L"))).toBe(true);
  });

  it("turns wide moves and slices into the face turns the cube reports", () => {
    expect(sameState(finalState("Rw"), finalState("L"))).toBe(true);
    expect(sameState(finalState("Rw R' U"), finalState("M' U"))).toBe(true);
    expect(sameState(finalState("r U"), finalState("Rw U"))).toBe(true);
    expect(sameState(finalState("Uw2 F"), finalState("D2 B"))).toBe(true);
    expect(sameState(finalState("Fw' U"), finalState("B' R"))).toBe(true);
    expect(sameState(finalState("E R"), finalState("U D' F"))).toBe(true);
    expect(sameState(finalState("S U"), finalState("B F' L"))).toBe(true);
  });

  it("groups turns on one axis", () => {
    const plan = planScramble("R L' U D2 F")!;
    expect(plan.aGroups.map((g) => [g.nFirst, g.nEnd])).toEqual([
      [0, 2],
      [2, 4],
      [4, 5],
    ]);
  });
});

describe("tracker", () => {
  it("follows the scramble, then starts and stops the solve", () => {
    let r = apply(ready("R U2 F'"), "R U");
    expect(trackView(r.state).aTokens.map((t) => t.status)).toEqual(["done", "next", "todo"]);
    expect(trackView(r.state).sRest).toBe("U");
    r = apply(r.state, "U F'");
    expect(r.aEvents).toEqual([{ type: "scrambled" }]);
    expect(r.state.phase).toBe("scrambled");
    r = apply(r.state, "F");
    expect(r.aEvents).toEqual([{ type: "start" }]);
    r = apply(r.state, "U2 R'");
    expect(r.aEvents).toEqual([{ type: "solved" }]);
    expect(r.state.phase).toBe("done");
  });

  it("accepts a half turn in either direction and commuting turns in any order", () => {
    expect(apply(ready("R2 U"), "R' R' U").state.phase).toBe("scrambled");
    expect(apply(ready("R L U"), "L R U").state.phase).toBe("scrambled");
  });

  it("asks to undo wrong turns", () => {
    let r = apply(ready("R U F"), "R F D'");
    expect(trackView(r.state).sUndo).toBe("D F'");
    r = apply(r.state, "D");
    expect(trackView(r.state).sUndo).toBe("F'");
    r = apply(r.state, "F'");
    expect(trackView(r.state).sUndo).toBe("");
    expect(apply(r.state, "U F").state.phase).toBe("scrambled");
  });

  it("gives up after too many wrong turns until the cube is solved", () => {
    const sWrong = "F B F B F B F".split(" ").slice(0, N_MAX_WRONG + 1).join(" ");
    let r = apply(ready("R U"), sWrong);
    expect(r.state.phase).toBe("unsolved");
    // Undo everything: the cube is solved again and the scramble starts over.
    r = apply(r.state, sWrong.split(" ").reverse().map((s) => `${s}'`).join(" "));
    expect(r.state.phase).toBe("scrambling");
    expect(apply(r.state, "R U").state.phase).toBe("scrambled");
  });

  it("waits for a solved cube and for the cube's state", () => {
    let state = setScramble(initialTrack(), "R");
    expect(state.phase).toBe("unsynced");
    state = syncUnsolved(state);
    expect(apply(state, "R").state.phase).toBe("unsynced");
    state = syncSolved(state);
    expect(state.phase).toBe("scrambling");
    // After a solve that ended unsolved (BLD DNF) the next scramble waits until the cube is solved.
    let r = apply(state, "R F");
    expect(r.state.phase).toBe("solving");
    r = { ...r, state: setScramble(r.state, "U") };
    expect(r.state.phase).toBe("unsolved");
    r = apply(r.state, "F' R'");
    expect(r.state.phase).toBe("scrambling");
  });

  it("knows a scramble that is already on the cube", () => {
    const r = apply(ready("R U"), "R U");
    expect(setScramble(r.state, "R U").phase).toBe("scrambled");
  });

  it("follows BLD scrambles with wide moves at the end", () => {
    let r = apply(ready("R U Rw Uw'"), "R U L");
    expect(r.state.phase).toBe("scrambling");
    r = apply(r.state, "B'");
    expect(r.state.phase).toBe("scrambled");
  });

  it("only detects the solve without a scramble", () => {
    let state = setScramble(syncSolved(initialTrack()), null);
    expect(state.phase).toBe("scrambling");
    state = apply(state, "R").state;
    expect(state.phase).toBe("solving");
    expect(trackView(state).aTokens).toEqual([]);
    expect(sameState(state.model, applyFaceTurn(solvedState(), "R", 1))).toBe(true);
    expect(apply(state, "R'").aEvents).toEqual([{ type: "solved" }]);
  });

  it("parses the cube's moves", () => {
    expect(parseCubeMove("R'")).toEqual({ face: "R", n: 3 });
    expect(parseCubeMove(" U ")).toEqual({ face: "U", n: 1 });
    expect(parseCubeMove("Rw")).toBeNull();
  });
});

describe("timer machine with a smart cube", () => {
  const cfg: TimerConfig = { nHoldMs: 300, bInspection: false, nPhases: 1 };
  const run = (events: TimerEvent[], config = cfg, from: TimerState = initialTimerState) => events.reduce((s, e) => transition(s, e, config), from);

  it("the first turn starts, the solved cube stops", () => {
    const state = run([{ type: "cube-start", t: 1000 }, { type: "cube-stop", t: 13_456.7 }]);
    expect(state).toMatchObject({ phase: "result", result: { nTimeMs: 12_456, penalty: "none", nStartTs: 1000, nStopTs: 13_456.7 } });
  });

  it("starts from inspection with its penalty", () => {
    const inspecting: TimerState = { phase: "inspecting", pointers: [], nInspectionStart: 0 };
    const state = run([{ type: "cube-start", t: 16_000 }, { type: "cube-stop", t: 26_000 }], cfg, inspecting);
    expect(state).toMatchObject({ phase: "result", result: { nTimeMs: 10_000, penalty: "plus2" } });
  });

  it("never starts over a finger on the screen and never stops what is not running", () => {
    const holding = run([{ type: "press", t: 0, id: "p:1" }]);
    expect(run([{ type: "cube-start", t: 10 }], cfg, holding)).toBe(holding);
    expect(run([{ type: "cube-stop", t: 10 }])).toBe(initialTimerState);
  });

  it("a BLD attempt started on the screen is stopped by the cube", () => {
    const running = run([
      { type: "press", t: 0, id: "p:1" },
      { type: "tick", t: 400 },
      { type: "release", t: 500, id: "p:1" },
    ]);
    expect(running.phase).toBe("running");
    expect(run([{ type: "cube-stop", t: 60_500 }], cfg, running)).toMatchObject({ phase: "result", result: { nTimeMs: 60_000 } });
    // The screen can still stop it too.
    expect(run([{ type: "press", t: 30_500, id: "p:2" }], cfg, running).phase).toBe("stopped");
  });

  it("keeps multiphase splits", () => {
    const state = run(
      [
        { type: "cube-start", t: 0 },
        { type: "press", t: 5000, id: "p:1" },
        { type: "release", t: 5100, id: "p:1" },
        { type: "cube-stop", t: 9000 },
      ],
      { ...cfg, nPhases: 2 },
    );
    expect(state).toMatchObject({ phase: "result", result: { phasesMs: [5000, 9000] } });
  });
});

describe("tracker edge cases", () => {
  it("parses every amount and merges turns on one face", () => {
    expect(sameState(finalState("R2' x2 U"), finalState("R2 D"))).toBe(true);
    // R R' cancels out completely; R L R is one group.
    expect(planScramble("U R R' F")!.aGroups).toHaveLength(2);
    expect(planScramble("R L R")!.aGroups[0]!.aTurns).toEqual([
      { face: "R", n: 2 },
      { face: "L", n: 1 },
    ]);
  });

  it("an invalid scramble only detects the solve", () => {
    let state = setScramble(syncSolved(initialTrack()), "R U 3Rw");
    expect(state.plan).toBeNull();
    expect(trackView(state)).toEqual({ phase: "scrambling", aTokens: [], sUndo: "", sRest: null });
    state = apply(state, "R").state;
    state = setScramble(state, "junk!");
    expect(state.phase).toBe("unsolved");
  });

  it("keeps the solve going when the cube reports solved state mid-solve, and ignores turns when done", () => {
    let r = apply(ready("R"), "R F");
    expect(r.state.phase).toBe("solving");
    const synced = syncSolved(r.state);
    expect(synced.phase).toBe("solving");
    expect(syncUnsolved(synced)).toBe(synced);
    r = apply(ready("R"), "R R'");
    expect(r.state.phase).toBe("done");
    expect(apply(r.state, "U").aEvents).toEqual([]);
  });

  it("an unsolved cube that is solved again lands on the scramble", () => {
    let state = setScramble(apply(syncSolved(initialTrack()), "F").state, "R");
    expect(state.phase).toBe("unsolved");
    expect(trackView(state).aTokens).toEqual([{ s: "R", status: "todo" }]);
    // Solving it lands right on the start; a cube that happens to end on the scrambled state reports it.
    const r = apply(state, "F' R");
    expect(r.aEvents).toEqual([{ type: "scrambled" }]);
    state = setScramble(apply(syncSolved(initialTrack()), "R F").state, "F");
    expect(apply(state, "F'").state.phase).toBe("unsolved");
  });

  it("shows the rest of a started group with two faces", () => {
    const r = apply(ready("R L2 U"), "L");
    expect(trackView(r.state).sRest).toBe("R L");
    expect(formatTurn({ face: "U", n: 2 })).toBe("U2");
  });
});
