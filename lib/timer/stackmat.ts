/**
 * Stackmat timers (Speed Stacks G3 to G5 and compatible ones) over their data cable (own implementation of the
 * public signal format). The cable carries a serial signal (1200 baud, 8 data bits, no parity, 1 stop bit) that
 * an audio input can record. The timer repeats its state about ten times a second:
 * [status, digits (m ss cc, or m ss mmm), checksum = 64 + sum of the digits, LF, CR].
 * The time comes from the timer, so the delay of the audio input never changes it.
 */
import type { GanPacket } from "./ganProtocol";

/** I = reset, A = ready (green light), space = running, S = stopped, L / R / C = left / right / both hands on the pads. */
const S_STATUSES = "IA SLRC";
const N_BAUD = 1200;
/** Quietest signal step that counts (full scale = 2); below it an open input only hisses. */
const N_MIN_STEP = 0.01;
/** The time rises about 0.1 s per packet and a second without packets is a lost signal: a larger jump is no running timer. */
const N_MAX_RISE_MS = 1500;
/** A step this large means that something is playing into the input. */
const N_SOUND_STEP = 0.05;

export interface StackmatPacket {
  sStatus: string;
  nTimeMs: number;
}

/** Reads the packet at the end of the bytes received so far; null while there is none. */
export function parseStackmatPacket(aBytes: readonly number[]): StackmatPacket | null {
  // The two end bytes, in either order.
  const aEnd = aBytes.slice(-2);
  if (!aEnd.includes(10) || !aEnd.includes(13)) return null;
  for (const nDigits of [6, 5]) {
    const aPacket = aBytes.slice(-(nDigits + 4));
    if (aPacket.length < nDigits + 4) continue;
    const sText = String.fromCharCode(...aPacket.slice(0, nDigits + 1));
    const sStatus = sText.charAt(0);
    const sDigits = sText.slice(1);
    if (!S_STATUSES.includes(sStatus) || !/^\d+$/.test(sDigits)) continue;
    const nSum = [...sDigits].reduce((n, s) => n + Number(s), 64);
    if (aPacket[nDigits + 1] !== nSum) continue;
    return { sStatus, nTimeMs: Number(sDigits.charAt(0)) * 60_000 + Number(sDigits.slice(1).padEnd(5, "0")) };
  }
  return null;
}

/** Serial receiver for one polarity: every byte is timed from its own start bit. */
class SerialReceiver {
  private bLast = true;
  /** Samples since the start bit began; -1 = waiting for one. */
  private nPos = -1;
  private nBit = 0;
  private nByte = 0;
  private aBytes: number[] = [];

  constructor(
    private readonly nSamplesPerBit: number,
    private readonly onPacket: (packet: StackmatPacket) => void,
  ) {}

  push(bMark: boolean) {
    const bStart = this.bLast && !bMark;
    this.bLast = bMark;
    if (this.nPos < 0) {
      if (!bStart) return;
      this.nPos = 0;
      this.nBit = 0;
      this.nByte = 0;
    }
    this.nPos++;
    // Each bit is read in its middle: start bit, 8 data bits (lowest first), stop bit.
    if (this.nPos < (this.nBit + 0.5) * this.nSamplesPerBit) return;
    const nBit = this.nBit++;
    if (nBit === 0) {
      if (bMark) this.nPos = -1;
    } else if (nBit <= 8) {
      if (bMark) this.nByte |= 1 << (nBit - 1);
    } else {
      this.nPos = -1;
      this.finishByte(bMark);
    }
  }

  private finishByte(bValid: boolean) {
    if (!bValid) {
      this.aBytes = [];
      return;
    }
    this.aBytes = [...this.aBytes.slice(-9), this.nByte];
    const packet = parseStackmatPacket(this.aBytes);
    if (!packet) return;
    this.aBytes = [];
    this.onPacket(packet);
  }
}

/**
 * Turns audio samples into packets. Only the steps of the signal count, not its level: audio inputs block direct
 * current, so a long bit sags. Some inputs turn the signal upside down, so both polarities are read.
 */
export class StackmatDecoder {
  private readonly aReceivers: readonly SerialReceiver[];
  private readonly aHistory: Float32Array;
  private readonly nDecay: number;
  private nIndex = 0;
  private nPeak = N_MIN_STEP;
  private bHigh = false;
  private nQuiet = 0;

  constructor(
    private readonly nSampleRate: number,
    onPacket: (packet: StackmatPacket) => void,
    /** After every second without a packet; bSound: the input is not silent. */
    private readonly onNoSignal: (bSound: boolean) => void,
  ) {
    const nSamplesPerBit = nSampleRate / N_BAUD;
    const take = (packet: StackmatPacket) => {
      this.nQuiet = 0;
      onPacket(packet);
    };
    this.aReceivers = [new SerialReceiver(nSamplesPerBit, take), new SerialReceiver(nSamplesPerBit, take)];
    this.aHistory = new Float32Array(Math.max(1, Math.round(nSamplesPerBit / 4)));
    // The remembered step size halves in 0.3 s: a click from plugging in is soon forgotten.
    this.nDecay = Math.pow(0.5, 1 / (0.3 * nSampleRate));
  }

  push(aSamples: Float32Array) {
    for (const nSample of aSamples) {
      const nStep = nSample - (this.aHistory[this.nIndex] ?? 0);
      this.aHistory[this.nIndex] = nSample;
      this.nIndex = (this.nIndex + 1) % this.aHistory.length;
      this.nPeak = Math.max(N_MIN_STEP, this.nPeak * this.nDecay, Math.abs(nStep));
      if (Math.abs(nStep) > this.nPeak * 0.4) this.bHigh = nStep > 0;
      this.aReceivers[0]?.push(this.bHigh);
      this.aReceivers[1]?.push(!this.bHigh);
      if (++this.nQuiet >= this.nSampleRate) {
        this.nQuiet = 0;
        this.onNoSignal(this.nPeak > N_SOUND_STEP);
      }
    }
  }
}

/** The Bluetooth timer's packets, and "reset": the running timer is back at 0 without a stop. */
export type StackmatEvent = GanPacket | { state: "reset"; nTimeMs?: undefined };

/**
 * Turns the repeated states into events. One packet alone never starts or stops anything (user report 2026-12-28: phantom
 * starts): running needs a time that goes up over two packets, a stop needs the same time twice. The time is the
 * timer's own, so waiting for the second packet (about 0.1 s) changes no result. The status alone says little: with
 * a hand on one pad, and on some timers always, it does not tell that the timer runs.
 */
export class StackmatTracker {
  private last: StackmatPacket | null = null;
  private bRunning = false;
  /** Packets in a row that look like running, and whether the time went up among them. */
  private nRunPackets = 0;
  private bRose = false;
  /** The timer really stood at 0 (seen twice). */
  private bAtZero = false;
  /** The time jumped up from there: standing still now, it is the solve of a missed start. */
  private bFromZero = false;
  private hands: "off" | "on" | "ready" = "off";

  push(packet: StackmatPacket): StackmatEvent[] {
    const last = this.last;
    this.last = packet;
    const { sStatus, nTimeMs } = packet;
    const bUp = last !== null && nTimeMs > last.nTimeMs;
    if (bUp || (sStatus === " " && nTimeMs > 0)) {
      this.nRunPackets++;
      if (bUp && nTimeMs - last.nTimeMs <= N_MAX_RISE_MS) this.bRose = true;
      if (this.bAtZero) this.bFromZero = true;
      this.bAtZero = false;
      if (this.bRunning || this.nRunPackets < 2 || !this.bRose) return [];
      this.bRunning = true;
      this.hands = "off";
      return [{ state: "running", nTimeMs }];
    }
    this.nRunPackets = 0;
    this.bRose = false;
    const bSame = last?.nTimeMs === nTimeMs;
    if (nTimeMs > 0) {
      if (!bSame) return [];
      const bStopped = this.bRunning || this.bFromZero;
      this.bRunning = false;
      this.bFromZero = false;
      if (!bStopped) return this.moveHands("off");
      this.hands = "off";
      return [{ state: "stopped", nTimeMs }];
    }
    this.bFromZero = false;
    this.bAtZero = bSame;
    if (this.bRunning) {
      if (!bSame) return [];
      this.bRunning = false;
      return [{ state: "reset" }];
    }
    return this.moveHands(sStatus === "A" ? "ready" : sStatus === "C" ? "on" : "off");
  }

  /** The signal is gone. A running attempt is remembered: its stop or reset still counts when the signal is back. */
  lost() {
    this.last = null;
    this.nRunPackets = 0;
    this.bRose = false;
    this.bFromZero = false;
    this.bAtZero = false;
    this.hands = "off";
  }

  /** Before a start only: a timer that still shows a time has to be reset first. */
  private moveHands(next: "off" | "on" | "ready"): StackmatEvent[] {
    const before = this.hands;
    this.hands = next;
    if (next === before) return [];
    if (next === "off") return [{ state: "hands-off" }];
    if (next === "on") return before === "off" ? [{ state: "hands-on" }] : [];
    return before === "off" ? [{ state: "hands-on" }, { state: "get-set" }] : [{ state: "get-set" }];
  }
}
