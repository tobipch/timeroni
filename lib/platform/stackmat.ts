/**
 * Stackmat timer on the audio input (data cable, e.g. Speed Stacks G5; user feedback 2026-12-28). An audio worklet
 * hands the samples to the decoder (lib/timer/stackmat.ts); nothing is recorded or sent. The input stays open as
 * long as the page, so the timer can be switched off and on again. On the next visit it opens by itself where the
 * browser remembers the permission.
 */
import { useSyncExternalStore } from "react";
import type { GanPacket } from "@/lib/timer/ganProtocol";
import { StackmatDecoder, StackmatTracker } from "@/lib/timer/stackmat";

/** waiting: the input is open, but no timer is heard. */
type StackmatStatus = "off" | "connecting" | "waiting" | "connected";

interface AudioInput {
  sId: string;
  sLabel: string;
}

export interface StackmatSnapshot {
  bSupported: boolean;
  status: StackmatStatus;
  /** Only while waiting: something is heard, but it is no timer. */
  bSound: boolean;
  /** Known once the browser has allowed the audio input. */
  aInputs: readonly AudioInput[];
  /** The chosen input, "" = the computer's default. */
  sInputId: string;
  /** Connected on this device before (the timer screen then offers a quick reconnect). */
  bRemembered: boolean;
  sError: string | null;
}

/** t: time of arrival (performance.now()). */
type StackmatListener = (packet: GanPacket, t: number) => void;

/** The chosen input's id; the key exists only after a first connection. */
const S_REMEMBER_KEY = "timeroni.stackmat";

const initialSnapshot: StackmatSnapshot = { bSupported: false, status: "off", bSound: false, aInputs: [], sInputId: "", bRemembered: false, sError: null };
let snapshot = initialSnapshot;
const listeners = new Set<() => void>();
const packetListeners = new Set<StackmatListener>();
let bProbed = false;
/** Closes the open input; null while there is none. */
let closeInput: (() => void) | null = null;
/** Raised by every connect and disconnect: an older connect that is still waiting gives up. */
let nAttempt = 0;

function set(patch: Partial<StackmatSnapshot>) {
  snapshot = { ...snapshot, ...patch };
  for (const listener of listeners) listener();
}

function readRemembered(): string | null {
  try {
    return localStorage.getItem(S_REMEMBER_KEY);
  } catch {
    // Storage blocked (private mode): there is simply nothing remembered.
    return null;
  }
}

function writeRemembered(sInputId: string | null) {
  try {
    if (sInputId === null) localStorage.removeItem(S_REMEMBER_KEY);
    else localStorage.setItem(S_REMEMBER_KEY, sInputId);
  } catch {
    // Storage blocked: the quick reconnect is only a convenience, the connection itself works.
  }
}

function errorText(error: unknown): string {
  const sName = error instanceof Error ? error.name : "";
  if (sName === "NotAllowedError") return "The browser blocks the microphone. Allow it for this site (icon in the address bar), then connect again.";
  if (sName === "NotFoundError") return "No audio input found. Plug in the cable or the USB audio adapter first.";
  if (sName === "OverconstrainedError") return "The chosen audio input is not there. Plug it in or pick another one.";
  return error instanceof Error ? error.message : String(error);
}

async function refreshInputs() {
  try {
    const aDevices = await navigator.mediaDevices.enumerateDevices();
    // Without permission the browser hides ids and names. Chrome lists the default input twice.
    const aInputs = aDevices.filter((d) => d.kind === "audioinput" && d.deviceId !== "" && d.deviceId !== "default" && d.deviceId !== "communications");
    set({ aInputs: aInputs.map((d) => ({ sId: d.deviceId, sLabel: d.label || "Audio input" })) });
  } catch (error: unknown) {
    // The list is only for picking another input; the default one works without it.
    console.warn("Audio inputs", error);
  }
}

/** Audio starts only after a tap or key on the page; after a silent reconnect it may have to wait for one. */
function resumeOnInput(context: AudioContext): () => void {
  const resume = () => {
    context.resume().catch((error: unknown) => console.warn("Stackmat audio", error));
  };
  const remove = () => {
    window.removeEventListener("pointerdown", resume);
    window.removeEventListener("keydown", resume);
  };
  const onState = () => {
    if (context.state === "running") remove();
  };
  if (context.state !== "running") {
    window.addEventListener("pointerdown", resume);
    window.addEventListener("keydown", resume);
    context.addEventListener("statechange", onState);
    resume();
  }
  return remove;
}

async function openInput(sInputId: string, bCurrent: () => boolean): Promise<void> {
  // The browser's voice filters would destroy the signal.
  const audio = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, ...(sInputId ? { deviceId: { exact: sInputId } } : {}) };
  const stream = await navigator.mediaDevices.getUserMedia({ audio });
  const context = new AudioContext();
  const removeResume = resumeOnInput(context);
  const close = () => {
    removeResume();
    for (const track of stream.getTracks()) track.stop();
    context.close().catch((error: unknown) => console.warn("Stackmat audio", error));
  };
  try {
    await context.audioWorklet.addModule("/worklets/stackmat.js");
  } catch (error: unknown) {
    close();
    throw error;
  }
  if (!bCurrent()) {
    close();
    return;
  }
  const tracker = new StackmatTracker();
  const decoder = new StackmatDecoder(
    context.sampleRate,
    (packet) => {
      if (snapshot.status !== "connected") set({ status: "connected", bSound: false });
      const t = performance.now();
      for (const event of tracker.push(packet)) for (const listener of packetListeners) listener(event, t);
    },
    (bSound) => {
      tracker.reset();
      if (snapshot.status !== "waiting" || snapshot.bSound !== bSound) set({ status: "waiting", bSound });
    },
  );
  const node = new AudioWorkletNode(context, "stackmat-input", { numberOfInputs: 1, numberOfOutputs: 0 });
  node.port.onmessage = (e: MessageEvent<Float32Array>) => {
    if (bCurrent()) decoder.push(e.data);
  };
  context.createMediaStreamSource(stream).connect(node);
  stream.getAudioTracks()[0]?.addEventListener("ended", () => {
    if (!bCurrent()) return;
    disconnectStackmat();
    set({ sError: "The audio input was unplugged." });
  });
  closeInput = close;
}

/** Opens the audio input; the browser asks for the microphone the first time. */
export async function connectStackmat(sInputId: string = snapshot.sInputId): Promise<void> {
  if (!snapshot.bSupported) return;
  disconnectStackmat();
  const nMine = nAttempt;
  const bCurrent = () => nMine === nAttempt;
  set({ status: "connecting", sInputId });
  try {
    await openInput(sInputId, bCurrent);
    if (!bCurrent()) return;
    writeRemembered(sInputId);
    set({ status: "waiting", bRemembered: true });
  } catch (error: unknown) {
    if (!bCurrent()) return;
    set({ status: "off", sError: errorText(error) });
  }
  await refreshInputs();
}

/** Closes the audio input; bForget also drops the quick reconnect on the timer screen. */
export function disconnectStackmat(bForget = false) {
  nAttempt++;
  closeInput?.();
  closeInput = null;
  if (bForget) writeRemembered(null);
  set({ status: "off", bSound: false, sError: null, ...(bForget ? { bRemembered: false, sInputId: "" } : {}) });
}

export function onStackmatPacket(listener: StackmatListener): () => void {
  packetListeners.add(listener);
  return () => packetListeners.delete(listener);
}

/** Opens the input again without a question, if the browser still allows it. */
async function reconnectSilently() {
  try {
    const permission = await navigator.permissions.query({ name: "microphone" });
    if (permission.state === "granted" && snapshot.status === "off") await connectStackmat();
  } catch (error: unknown) {
    // Some browsers do not know this permission: the user connects by hand.
    console.warn("Stackmat reconnect", error);
  }
}

/** Checks support once (needs the browser). */
function probe() {
  if (bProbed) return;
  bProbed = true;
  // Old browsers and insecure origins have no mediaDevices, whatever the DOM types say.
  const media = navigator.mediaDevices as MediaDevices | undefined;
  if (!media || typeof AudioWorkletNode === "undefined") return;
  const sRemembered = readRemembered();
  // Deferred: probe() runs inside subscribe, where listeners must not be called synchronously.
  queueMicrotask(() => {
    set({ bSupported: true, bRemembered: sRemembered !== null, sInputId: sRemembered ?? "" });
    if (sRemembered !== null) void reconnectSilently();
  });
}

function subscribe(listener: () => void): () => void {
  probe();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useStackmat(): StackmatSnapshot {
  return useSyncExternalStore(subscribe, () => snapshot, () => initialSnapshot);
}
