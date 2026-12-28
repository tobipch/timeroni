import { describe, expect, it, vi } from "vitest";
import { parseStackmatPacket, StackmatDecoder, StackmatTracker, type StackmatPacket } from "@/lib/timer/stackmat";
import { stackmatAudio, stackmatBytes, type SignalOptions } from "./stackmatSignal";

const A_SOLVE: [string, string][] = [["I", "000000"], ["C", "000000"], ["A", "000000"], [" ", "000113"], [" ", "012245"], ["C", "012345"], ["S", "012345"]];

function decode(aSamples: Float32Array, nRate: number, nBlock = 1024) {
  const aPackets: StackmatPacket[] = [];
  const onNoSignal = vi.fn();
  const decoder = new StackmatDecoder(nRate, (p) => aPackets.push(p), onNoSignal);
  for (let n = 0; n < aSamples.length; n += nBlock) decoder.push(aSamples.subarray(n, n + nBlock));
  return { aPackets, onNoSignal };
}

describe("Stackmat packets", () => {
  it("reads milliseconds (G4, G5) and hundredths (older timers)", () => {
    expect(parseStackmatPacket(stackmatBytes("S", "102345"))).toEqual({ sStatus: "S", nTimeMs: 62_345 });
    expect(parseStackmatPacket(stackmatBytes("S", "10234"))).toEqual({ sStatus: "S", nTimeMs: 62_340 });
    expect(parseStackmatPacket([1, 2, ...stackmatBytes(" ", "959999")])).toEqual({ sStatus: " ", nTimeMs: 599_999 });
  });

  it("rejects anything else", () => {
    const good = stackmatBytes("S", "012345");
    expect(parseStackmatPacket([])).toBeNull();
    expect(parseStackmatPacket(good.slice(0, -1))).toBeNull();
    expect(parseStackmatPacket(good.slice(3))).toBeNull();
    expect(parseStackmatPacket(good.with(3, 51))).toBeNull(); // wrong checksum
    expect(parseStackmatPacket(good.with(0, 88))).toBeNull(); // unknown status
    expect(parseStackmatPacket(good.with(2, 65))).toBeNull(); // not a digit
  });
});

describe("Stackmat signal", () => {
  const aBytes = A_SOLVE.map(([sStatus, sDigits]) => stackmatBytes(sStatus, sDigits));
  const aExpected = aBytes.map((a) => parseStackmatPacket(a));
  const cases: [string, SignalOptions][] = [
    ["48 kHz", { nRate: 48_000 }],
    ["44.1 kHz", { nRate: 44_100 }],
    ["16 kHz", { nRate: 16_000 }],
    ["upside down", { nRate: 48_000, bInverted: true }],
    ["quiet", { nRate: 48_000, nGain: 0.02, nNoise: 0.002 }],
    ["overdriven, noisy", { nRate: 44_100, nGain: 1, nNoise: 0.15 }],
    ["through a high-pass", { nRate: 48_000, nHighPassHz: 60, nNoise: 0.02 }],
    ["through a high-pass, upside down", { nRate: 44_100, nHighPassHz: 60, bInverted: true }],
  ];
  it.each(cases)("reads every packet: %s", (_, options) => {
    expect(decode(stackmatAudio(aBytes, options), options.nRate).aPackets).toEqual(aExpected);
  });

  it("starting in the middle of a packet loses only that packet", () => {
    const aAudio = stackmatAudio(aBytes, { nRate: 48_000 });
    expect(decode(aAudio.subarray(3000), 48_000, 128).aPackets).toEqual(aExpected.slice(1));
  });

  it("noise is no timer; every second without a packet is reported", () => {
    const silent = decode(new Float32Array(100_000), 48_000);
    expect(silent.aPackets).toEqual([]);
    expect(silent.onNoSignal.mock.calls).toEqual([[false], [false]]);
    let nSeed = 7;
    const noise = decode(Float32Array.from({ length: 480_000 }, () => ((nSeed = (nSeed * 16807) % 2147483647) / 2147483647 - 0.5)), 48_000);
    expect(noise.aPackets).toEqual([]);
    expect(noise.onNoSignal).toHaveBeenCalledTimes(10);
    expect(noise.onNoSignal).toHaveBeenLastCalledWith(true);
  });
});

describe("Stackmat events", () => {
  const run = (tracker: StackmatTracker, ...aSteps: [string, number][]) => aSteps.flatMap(([sStatus, nTimeMs]) => tracker.push({ sStatus, nTimeMs }));

  it("a whole solve", () => {
    const tracker = new StackmatTracker();
    expect(run(tracker, ["I", 0], ["L", 0], ["C", 0], ["C", 0])).toEqual([{ state: "hands-on" }]);
    expect(run(tracker, ["A", 0], ["A", 0])).toEqual([{ state: "get-set" }]);
    expect(run(tracker, [" ", 90])).toEqual([]);
    expect(run(tracker, [" ", 190], ["L", 290], ["L", 390])).toEqual([{ state: "running", nTimeMs: 190 }]);
    // Both hands stop it; the first packet may still have the time going up.
    expect(run(tracker, ["C", 450])).toEqual([]);
    expect(run(tracker, ["C", 450])).toEqual([{ state: "stopped", nTimeMs: 450 }]);
    // Shown until the reset: neither hands nor repeats are a new solve.
    expect(run(tracker, ["S", 450], ["C", 450], ["A", 450], ["S", 450], ["I", 0])).toEqual([]);
    expect(run(tracker, ["A", 0], ["I", 0])).toEqual([{ state: "hands-on" }, { state: "get-set" }, { state: "hands-off" }]);
  });

  it("ready falls back to hands on without a new event", () => {
    expect(run(new StackmatTracker(), ["C", 0], ["A", 0], ["C", 0], ["I", 0])).toEqual([{ state: "hands-on" }, { state: "get-set" }, { state: "hands-off" }]);
  });

  it("timers that always send the same status are read from the time", () => {
    for (const sStatus of ["S", "I"]) {
      expect(run(new StackmatTracker(), [sStatus, 0], [sStatus, 100], [sStatus, 200], [sStatus, 250], [sStatus, 250], [sStatus, 250])).toEqual([
        { state: "running", nTimeMs: 200 },
        { state: "stopped", nTimeMs: 250 },
      ]);
    }
  });

  it("a single wrong packet starts and stops nothing (phantom starts)", () => {
    for (const wrong of [[" ", 0], [" ", 70], ["I", 4000], ["S", 4000]] as [string, number][]) {
      expect(run(new StackmatTracker(), ["I", 0], ["I", 0], wrong, ["I", 0], wrong, ["I", 0])).toEqual([]);
      expect(run(new StackmatTracker(), ["S", 3170], ["S", 3170], wrong, ["S", 3170], ["S", 3170])).toEqual([]);
    }
    expect(run(new StackmatTracker(), ["S", 3170], ["S", 3170], ["S", 0], ["I", 3170], ["I", 3170])).toEqual([]);
    // A timer that says "running" but stands still.
    expect(run(new StackmatTracker(), ["I", 0], [" ", 0], [" ", 0], ["I", 0])).toEqual([]);
    expect(run(new StackmatTracker(), [" ", 3170], [" ", 3170], [" ", 3170])).toEqual([]);
    // In a real solve neither.
    expect(run(new StackmatTracker(), ["A", 0], [" ", 100], [" ", 200], ["I", 0], [" ", 400], ["S", 50], [" ", 600], ["S", 700], ["S", 700])).toEqual([
      { state: "hands-on" },
      { state: "get-set" },
      { state: "running", nTimeMs: 200 },
      { state: "stopped", nTimeMs: 700 },
    ]);
  });

  it("a missed start still gives the solve; a time from before connecting does not", () => {
    expect(run(new StackmatTracker(), ["A", 0], ["A", 0], ["S", 900], ["S", 900], ["S", 900])).toEqual([{ state: "hands-on" }, { state: "get-set" }, { state: "stopped", nTimeMs: 900 }]);
    expect(run(new StackmatTracker(), ["S", 12_340], ["S", 12_340])).toEqual([]);
  });

  it("back at 0 without a stop ends the attempt", () => {
    const tracker = new StackmatTracker();
    expect(run(tracker, ["I", 0], [" ", 100], [" ", 200], ["I", 0], ["I", 0], ["C", 0])).toEqual([{ state: "running", nTimeMs: 200 }, { state: "reset" }, { state: "hands-on" }]);
  });

  it("the signal drops out: the stop or reset still counts afterwards, an old time does not", () => {
    for (const [end, event] of [[["S", 5000], { state: "stopped", nTimeMs: 5000 }], [["I", 0], { state: "reset" }]] as const) {
      const tracker = new StackmatTracker();
      run(tracker, ["I", 0], [" ", 100], [" ", 200]);
      tracker.lost();
      expect(run(tracker, [...end], [...end], [...end])).toEqual([event]);
      tracker.lost();
      expect(run(tracker, ["S", 5000], ["S", 5000])).toEqual([]);
    }
  });
});
