import { describe, expect, it } from "vitest";
import { crc16Ccitt, parseGanPacket } from "@/lib/timer/ganProtocol";
import { initialTimerState, S_EXTERNAL_ID, transition, type TimerConfig, type TimerEvent, type TimerState } from "@/lib/timer/machine";

/** Builds a GAN state packet with a valid CRC. */
function packet(nState: number, aPayload: number[] = []): Uint8Array {
  const aBody = [0x01, nState, ...aPayload];
  const aHead = [0xfe, aBody.length + 4];
  const nCrc = crc16Ccitt(new Uint8Array(aBody));
  return new Uint8Array([...aHead, ...aBody, nCrc & 0xff, nCrc >> 8]);
}

describe("GAN timer packets", () => {
  it("CRC-16/CCITT-FALSE check value", () => {
    expect(crc16Ccitt(new TextEncoder().encode("123456789"))).toBe(0x29b1);
  });

  it("parses every state", () => {
    expect(parseGanPacket(packet(1))).toEqual({ state: "get-set" });
    expect(parseGanPacket(packet(2))).toEqual({ state: "hands-off" });
    expect(parseGanPacket(packet(3))).toEqual({ state: "running" });
    expect(parseGanPacket(packet(5))).toEqual({ state: "idle" });
    expect(parseGanPacket(packet(6))).toEqual({ state: "hands-on" });
    expect(parseGanPacket(packet(7))).toEqual({ state: "finished" });
  });

  it("reads the stopped time (min, s, ms LE)", () => {
    // 1:02.345
    expect(parseGanPacket(packet(4, [1, 2, 345 & 0xff, 345 >> 8]))).toEqual({ state: "stopped", nTimeMs: 62_345 });
  });

  it("rejects bad packets", () => {
    expect(parseGanPacket(new Uint8Array([0xfe, 1]))).toBeNull();
    const bad = packet(3);
    bad[0] = 0xfd;
    expect(parseGanPacket(bad)).toBeNull();
    const badCrc = packet(3);
    badCrc[3] = 6;
    expect(parseGanPacket(badCrc)).toBeNull();
    expect(parseGanPacket(packet(9))).toBeNull();
    expect(parseGanPacket(packet(4))).toBeNull();
  });
});

const cfg: TimerConfig = { nHoldMs: 300, bInspection: false, nPhases: 1 };
const cfgInsp: TimerConfig = { ...cfg, bInspection: true };
const cfgPhases: TimerConfig = { ...cfg, nPhases: 3 };
const handsOn = (t: number): TimerEvent => ({ type: "ext-hands-on", t });
const handsOff: TimerEvent = { type: "ext-hands-off" };
const ready: TimerEvent = { type: "ext-ready" };
const start = (t: number): TimerEvent => ({ type: "ext-start", t });
const stop = (t: number, nTimeMs: number): TimerEvent => ({ type: "ext-stop", t, nTimeMs });
const detach: TimerEvent = { type: "ext-detach" };

function run(events: TimerEvent[], config = cfg, from: TimerState = initialTimerState): TimerState {
  return events.reduce((s, e) => transition(s, e, config), from);
}

describe("timer machine with a Bluetooth timer", () => {
  it("hands on -> ready -> start -> stop records the timer's own time", () => {
    const holding = run([handsOn(1000)]);
    expect(holding).toEqual({ phase: "holding", pointers: [S_EXTERNAL_ID], nHoldStart: 1000, nInspectionStart: null });
    // The phone's hold time does not make it ready; the timer does.
    expect(run([{ type: "tick", t: 5000 }], cfg, holding)).toBe(holding);
    const running = run([ready, start(1600)], cfg, holding);
    expect(running).toEqual({ phase: "running", pointers: [], nStart: 1600, inspectionPenalty: "none", splits: [], bExternal: true });
    expect(run([stop(11_700, 10_123.9)], cfg, running)).toEqual({
      phase: "result",
      pointers: [],
      result: { nTimeMs: 10_123, penalty: "none", nStartTs: 1600, nStopTs: 11_700, phasesMs: null },
    });
  });

  it("a screen press does not stop an attempt the timer started, until the timer is gone", () => {
    const running = run([handsOn(0), ready, start(500)]);
    const pressed = run([{ type: "press", t: 900, id: "a" }], cfg, running);
    expect(pressed.phase).toBe("running");
    const detached = run([{ type: "release", t: 950, id: "a" }, detach], cfg, pressed);
    expect(detached).toEqual({ phase: "running", pointers: [], nStart: 500, inspectionPenalty: "none", splits: [] , bExternal: true, bLost: true });
    expect(run([detach], cfg, detached)).toBe(detached);
    // The connection comes back before anyone stopped it: the timer's stop counts.
    expect(run([stop(9000, 8000)], cfg, detached)).toMatchObject({ phase: "result", result: { nTimeMs: 8000 } });
    expect(run([{ type: "press", t: 2000, id: "a" }], cfg, detached).phase).toBe("stopped");
  });

  it("the timer never stops an attempt the screen started", () => {
    const running = run([{ type: "press", t: 0, id: "a" }, { type: "tick", t: 300 }, { type: "release", t: 400, id: "a" }]);
    expect(run([stop(1000, 600)], cfg, running)).toBe(running);
    expect(run([detach], cfg, running)).toBe(running);
  });

  it("hands lifted early abort the hold; inspection keeps running", () => {
    expect(run([handsOn(0), handsOff])).toEqual(initialTimerState);
    const inspecting = run([{ type: "press", t: 0, id: "a" }, { type: "release", t: 10, id: "a" }], cfgInsp);
    const holding = run([handsOn(5000)], cfgInsp, inspecting);
    expect(holding).toEqual({ phase: "holding", pointers: [S_EXTERNAL_ID], nHoldStart: 5000, nInspectionStart: 10 });
    expect(run([handsOff], cfgInsp, holding)).toEqual(inspecting);
    expect(run([ready, detach], cfgInsp, holding)).toEqual(inspecting);
    // Started within 15 s: no penalty; within 17 s: +2.
    expect(run([ready, start(9000)], cfgInsp, holding)).toMatchObject({ phase: "running", inspectionPenalty: "none" });
    expect(run([ready, start(16_000)], cfgInsp, holding)).toMatchObject({ phase: "running", inspectionPenalty: "plus2" });
  });

  it("hands on with inspection enabled but not started skips inspection", () => {
    expect(run([handsOn(0)], cfgInsp).phase).toBe("holding");
  });

  it("ignores hands on while a finger is on the screen or during an attempt", () => {
    const fingerDown = run([{ type: "press", t: 0, id: "a" }], cfgInsp);
    expect(run([handsOn(10)], cfgInsp, fingerDown)).toBe(fingerDown);
    const running = run([handsOn(0), ready, start(500)]);
    expect(run([handsOn(600), ready, handsOff], cfg, running)).toBe(running);
  });

  it("a screen finger during the timer's hold aborts it; the timer's hands then leave", () => {
    const aborted = run([handsOn(0), { type: "press", t: 100, id: "a" }]);
    expect(aborted).toEqual({ phase: "idle", pointers: [S_EXTERNAL_ID, "a"] });
    expect(run([handsOff], cfg, aborted)).toEqual({ phase: "idle", pointers: ["a"] });
    expect(run([detach], cfg, initialTimerState)).toBe(initialTimerState);
  });

  it("takes a start or stop even when earlier events were missed", () => {
    expect(run([start(100)])).toMatchObject({ phase: "running", nStart: 100, bExternal: true });
    expect(run([stop(10_000, 8000)])).toEqual({
      phase: "result",
      pointers: [],
      result: { nTimeMs: 8000, penalty: "none", nStartTs: 2000, nStopTs: 10_000, phasesMs: null },
    });
    const running = run([start(100)]);
    expect(run([start(200)], cfg, running)).toBe(running);
    const result = run([stop(1000, 500)], cfg, running);
    expect(run([stop(2000, 500), start(3000)], cfg, result).phase).toBe("running");
    expect(run([stop(2000, 500)], cfg, result)).toBe(result);
  });

  it("back at 0 without a stop ends the attempt unsaved; one from the screen goes on", () => {
    const reset: TimerEvent = { type: "ext-reset" };
    expect(run([start(100), reset])).toEqual({ phase: "idle", pointers: [] });
    expect(run([start(100), detach, reset])).toEqual({ phase: "idle", pointers: [] });
    expect(run([reset])).toBe(initialTimerState);
    const own = run([{ type: "press", t: 0, id: "a" }, { type: "release", t: 900, id: "a" }]);
    expect(own.phase).toBe("running");
    expect(run([reset], cfg, own)).toBe(own);
  });

  it("a missed start after too long an inspection is a DNF", () => {
    const inspecting = run([{ type: "press", t: 0, id: "a" }, { type: "release", t: 10, id: "a" }], cfgInsp);
    expect(run([stop(30_000, 5000)], cfgInsp, inspecting)).toMatchObject({ phase: "result", result: { penalty: "dnf" } });
  });

  it("multiphase: screen presses split, the timer stops", () => {
    let state = run([handsOn(0), ready, start(1000)], cfgPhases);
    state = run([{ type: "press", t: 4000, id: "a" }, { type: "release", t: 4100, id: "a" }], cfgPhases, state);
    state = run([stop(9000, 8000)], cfgPhases, state);
    expect(state).toMatchObject({ phase: "result", result: { nTimeMs: 8000, phasesMs: [3000, 8000] } });
  });
});
