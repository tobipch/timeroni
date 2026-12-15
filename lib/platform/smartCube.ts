/**
 * Smart cube connection (GAN, MoYu) over Web Bluetooth, and the scramble tracking that runs on its turns
 * (lib/smartcube/tracker.ts). The Bluetooth libraries live in a separate bundle (public/vendor/cubing/
 * smartcube.js, ~120 KB gzip) that is loaded only on connect. The device chooser is opened here, inside the
 * tap, before that bundle loads (a late requestDevice would lose the user activation); the libraries then
 * get the chosen device when they ask the browser for one.
 */
import { useSyncExternalStore } from "react";
import type { CubeBrand, CubeLink, CubeLinkEvent, SmartCubeModule } from "@/lib/smartcube/link";
import { formatTurn, initialTrack, parseCubeMove, sameState, setScramble, syncSolved, syncUnsolved, trackView, turn, type FaceTurn, type TrackState, type TrackView } from "@/lib/smartcube/tracker";
import { applyFaceTurn, solvedState, type CubeState } from "@/lib/scramble/subsets";

interface BtDevice extends EventTarget {
  id: string;
  name?: string;
  gatt?: { connected: boolean; disconnect(): void };
}
interface RequestOptions {
  filters?: { namePrefix: string }[];
  acceptAllDevices?: boolean;
  optionalServices: string[];
  optionalManufacturerData?: number[];
}
interface Bluetooth {
  requestDevice(options: RequestOptions): Promise<BtDevice>;
  getDevices?: () => Promise<BtDevice[]>;
}

type CubeStatus = "disconnected" | "connecting" | "connected";

export interface SmartCubeSnapshot {
  status: CubeStatus;
  sDeviceName: string | null;
  nBattery: number | null;
  /** A cube was connected on this device before (the timer screen offers a quick reconnect). */
  bRemembered: boolean;
  sError: string | null;
  /** The library needs the cube's MAC address (Settings shows a field for it). */
  sMacRequest: string | null;
  view: TrackView;
}

/**
 * What the timers react to; t is on the performance.now() clock. "turn": every turn of a running solve.
 * aMoves: the solve's turns so far (in the frame of the scramble, e.g. yellow on top in the Alg Trainer).
 */
export interface SmartCubeTimerEvent {
  type: "scrambled" | "start" | "turn" | "solved";
  t: number;
  aMoves: readonly string[];
}

export interface TrackOptions {
  /** The scramble is done with yellow on top, green in front (Alg Trainer); default white on top. */
  bYellowTop?: boolean;
  /** When the solve is done (default: the cube solved). */
  goal?: (state: CubeState) => boolean;
}

const S_REMEMBER_KEY = "timeroni.smartCube";
const S_MAC_KEY = "timeroni.smartCubeMacs";
const S_MODULE_URL = "/vendor/cubing/smartcube.js";
/** After the chooser: how long the cube may take to answer. */
const N_CONNECT_TIMEOUT_MS = 30_000;
/** While the cube's state is unknown, it is asked again this long after the last turn. */
const N_STATE_POLL_MS = 400;

const A_SERVICES = [
  "6e400001-b5a3-f393-e0a9-e50e24dc4179", // GAN Gen2
  "8653000a-43e6-47b7-9cb0-5fc21d4ae340", // GAN Gen3
  "00000010-0000-fff7-fff6-fff5fff4fff0", // GAN Gen4
  "0783b03e-7735-b5a0-1760-a305d2795cb0", // MoYu (WCU MY32)
];
const A_NAME_PREFIXES = ["GAN", "MG", "AiCube", "WCU_MY3"];
/** GAN puts the cube's MAC address into the manufacturer data of its advertisement (company ids 0x0001..0xFF01). */
const A_GAN_COMPANY_IDS = Array.from({ length: 256 }, (_, i) => (i << 8) | 0x01);

let track: TrackState = initialTrack();
let bYellowTop = false;
/** The cube's turns (its own frame) since it was last solved: the model is rebuilt from them when the frame changes. */
let aSinceSolved: FaceTurn[] = [];
/** More turns than this without the cube being solved: the history is dropped and the state counts as unknown. */
const N_MAX_HISTORY = 5000;
let aSolveMoves: string[] = [];
let sViewKey = "";
let snapshot: SmartCubeSnapshot = {
  status: "disconnected",
  sDeviceName: null,
  nBattery: null,
  bRemembered: false,
  sError: null,
  sMacRequest: null,
  view: trackView(track),
};
const listeners = new Set<() => void>();
const timerListeners = new Set<(event: SmartCubeTimerEvent) => void>();
let link: CubeLink | null = null;
let device: BtDevice | null = null;
let macAnswer: ((sMac: string | null) => void) | null = null;
let nPollTimer: number | null = null;
let nLastMoveT = 0;
let bProbed = false;
let pModule: Promise<SmartCubeModule> | null = null;

function bluetooth(): Bluetooth | null {
  if (typeof navigator === "undefined") return null;
  const bt = (navigator as Navigator & { bluetooth?: Bluetooth }).bluetooth;
  return bt && typeof bt.requestDevice === "function" ? bt : null;
}

function set(patch: Partial<SmartCubeSnapshot>) {
  snapshot = { ...snapshot, ...patch };
  for (const listener of listeners) listener();
}

/** Yellow on top, green in front = the cube turned z2: U and D, R and L swap names. */
const M_YELLOW_TOP: Record<FaceTurn["face"], FaceTurn["face"]> = { U: "D", D: "U", R: "L", L: "R", F: "F", B: "B" };
const toFrame = (move: FaceTurn): FaceTurn => (bYellowTop ? { face: M_YELLOW_TOP[move.face], n: move.n } : move);

function setTrack(next: TrackState) {
  track = next;
  if (next.bKnown && sameState(next.model, solvedState())) aSinceSolved = [];
  const view = trackView(track);
  // Only a changed view re-renders (no React work during a solve: the view stays the same then).
  const sKey = JSON.stringify(view);
  if (sKey === sViewKey) return;
  sViewKey = sKey;
  set({ view });
}

function readJson(sKey: string): unknown {
  try {
    const s = localStorage.getItem(sKey);
    return s ? (JSON.parse(s) as unknown) : null;
  } catch {
    // Storage blocked or a broken value: nothing remembered.
    return null;
  }
}

function writeJson(sKey: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(sKey);
    else localStorage.setItem(sKey, JSON.stringify(value));
  } catch {
    // Storage blocked: remembering is only a convenience.
  }
}

interface Remembered {
  sId: string;
  sName: string;
}

function readRemembered(): Remembered | null {
  const raw = readJson(S_REMEMBER_KEY) as Partial<Remembered> | null;
  return raw && typeof raw.sId === "string" && typeof raw.sName === "string" ? { sId: raw.sId, sName: raw.sName } : null;
}

/** "ab-cd-ef-12-34-56" -> "AB:CD:EF:12:34:56"; null if it is not a MAC address. */
export function normalizeMac(sMac: string): string | null {
  const s = sMac.trim().replace(/-/g, ":").toUpperCase();
  return /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(s) ? s : null;
}

function savedMac(sName: string): string | null {
  const book = readJson(S_MAC_KEY);
  if (!book || typeof book !== "object") return null;
  const sMac = (book as Record<string, unknown>)[sName];
  return typeof sMac === "string" ? normalizeMac(sMac) : null;
}

function saveMac(sName: string, sMac: string | null) {
  const sClean = sMac ? normalizeMac(sMac) : null;
  if (!sName || !sClean || sClean === "00:00:00:00:00:00") return;
  const book = readJson(S_MAC_KEY);
  writeJson(S_MAC_KEY, { ...(book && typeof book === "object" ? book : {}), [sName]: sClean });
}

/** Asked by the library when it cannot find the MAC address by itself; Settings shows the field. */
function askMac(sName: string): Promise<string | null> {
  const sSaved = savedMac(sName);
  if (sSaved) return Promise.resolve(sSaved);
  return new Promise((resolve) => {
    macAnswer = resolve;
    set({ sMacRequest: sName || "Smart cube" });
  });
}

/** The user typed the MAC address (or cancelled with null). */
export function answerMacRequest(sMac: string | null) {
  const resolve = macAnswer;
  const sName = snapshot.sMacRequest;
  macAnswer = null;
  set({ sMacRequest: null });
  const sClean = sMac === null ? null : normalizeMac(sMac);
  if (sClean && sName !== null) saveMac(sName, sClean);
  resolve?.(sClean);
}

function brandOf(sName: string): CubeBrand | null {
  if (/^(GAN|MG|AiCube)/i.test(sName)) return "gan";
  if (/^WCU_MY3/i.test(sName)) return "moyu";
  return null;
}

function isChromium(): boolean {
  return typeof navigator !== "undefined" && "userAgentData" in navigator;
}

function loadModule(): Promise<SmartCubeModule> {
  pModule ??= (import(/* webpackIgnore: true */ /* turbopackIgnore: true */ S_MODULE_URL) as Promise<SmartCubeModule>).catch((error: unknown) => {
    pModule = null;
    throw error;
  });
  return pModule;
}

/** Runs the library's connect with navigator.bluetooth.requestDevice answering with the device picked already. */
async function withChosenDevice<T>(bt: Bluetooth, chosen: BtDevice, connect: () => Promise<T>): Promise<T> {
  const own = Object.getOwnPropertyDescriptor(bt, "requestDevice");
  Object.defineProperty(bt, "requestDevice", { value: async () => chosen, configurable: true, writable: true });
  try {
    return await connect();
  } finally {
    if (own) Object.defineProperty(bt, "requestDevice", own);
    else delete (bt as Partial<Bluetooth>).requestDevice;
  }
}

async function chooseDevice(bt: Bluetooth): Promise<BtDevice> {
  if (!isChromium()) {
    // Bluefy (iOS) rejects manufacturer data and often lists nothing for name filters: show every device.
    return bt.requestDevice({ acceptAllDevices: true, optionalServices: A_SERVICES });
  }
  const options: RequestOptions = {
    filters: A_NAME_PREFIXES.map((namePrefix) => ({ namePrefix })),
    optionalServices: A_SERVICES,
    optionalManufacturerData: A_GAN_COMPANY_IDS,
  };
  try {
    return await bt.requestDevice(options);
  } catch (error: unknown) {
    // An older Chrome refuses optionalManufacturerData; GAN then asks for the MAC address instead.
    if (!(error instanceof TypeError)) throw error;
    delete options.optionalManufacturerData;
    return bt.requestDevice(options);
  }
}

function emit(event: SmartCubeTimerEvent) {
  for (const listener of timerListeners) listener(event);
}

function clearPoll() {
  if (nPollTimer !== null) window.clearTimeout(nPollTimer);
  nPollTimer = null;
}

/** While the cube's state is unknown, ask it again after the turns stop (it answers with its state). */
function pollState() {
  clearPoll();
  nPollTimer = window.setTimeout(() => {
    nPollTimer = null;
    link?.requestState().catch((error: unknown) => console.warn("Smart cube state request", error));
  }, N_STATE_POLL_MS);
}

function onLinkEvent(event: CubeLinkEvent) {
  switch (event.type) {
    case "move": {
      const cubeMove = parseCubeMove(event.sMove);
      if (!cubeMove) return;
      nLastMoveT = event.t;
      aSinceSolved.push(cubeMove);
      const move = toFrame(cubeMove);
      const bWasSolving = track.phase === "solving";
      const result = turn(track, move);
      if (result.event?.type === "start") aSolveMoves = [];
      if (result.event?.type === "start" || bWasSolving) aSolveMoves.push(formatTurn(move));
      setTrack(result.state);
      if (aSinceSolved.length > N_MAX_HISTORY) {
        aSinceSolved = [];
        setTrack({ ...track, bKnown: false, phase: "unsynced" });
      }
      if (result.event) emit({ type: result.event.type, t: event.t, aMoves: aSolveMoves });
      else if (bWasSolving) emit({ type: "turn", t: event.t, aMoves: aSolveMoves });
      if (!track.bKnown) pollState();
      return;
    }
    case "state":
      if (!event.bSolved) {
        setTrack(syncUnsolved(track));
        return;
      }
      if (track.phase === "solving") {
        // The last turn was missed and the cube's own state shows it solved: the solve ended at the last turn seen.
        setTrack({ ...syncSolved(track), phase: "done" });
        emit({ type: "solved", t: nLastMoveT, aMoves: aSolveMoves });
        return;
      }
      setTrack(syncSolved(track));
      return;
    case "battery":
      set({ nBattery: event.nPercent });
      return;
    case "disconnect":
      dropLink();
      return;
  }
}

function onGattDisconnected() {
  dropLink();
}

function dropLink() {
  clearPoll();
  link = null;
  device?.removeEventListener("gattserverdisconnected", onGattDisconnected);
  device = null;
  // The cube may be turned while it is away: its state is unknown until it reports again.
  setTrack({ ...track, bKnown: false, phase: "unsynced" });
  set({ status: "disconnected", nBattery: null });
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function attach(bt: Bluetooth, chosen: BtDevice) {
  const sName = chosen.name ?? "";
  const brand = brandOf(sName);
  if (!brand) throw new Error(`${sName || "This device"} is not a supported smart cube (GAN or MoYu).`);
  set({ sDeviceName: sName });
  const cubeModule = await loadModule();
  let nTimer = 0;
  const timeout = new Promise<never>((_, reject) => {
    nTimer = window.setTimeout(() => reject(new Error("The cube did not answer. Switch it off and on, then try again.")), N_CONNECT_TIMEOUT_MS);
  });
  // Waiting for a typed MAC address does not count against the timeout.
  const pConnect = withChosenDevice(bt, chosen, () => cubeModule.connectCube(brand, onLinkEvent, askMac));
  let next: CubeLink;
  try {
    next = await Promise.race([pConnect, timeout.catch((error: unknown) => (macAnswer ? pConnect : Promise.reject(error)))]);
  } finally {
    window.clearTimeout(nTimer);
  }
  link = next;
  device = chosen;
  chosen.addEventListener("gattserverdisconnected", onGattDisconnected);
  saveMac(next.sName || sName, next.sMac);
  writeJson(S_REMEMBER_KEY, { sId: chosen.id, sName: next.sName || sName });
  setTrack({ ...track, bKnown: false, phase: "unsynced" });
  set({ status: "connected", sDeviceName: next.sName || sName, bRemembered: true });
  await next.requestState().catch((error: unknown) => console.warn("Smart cube state request", error));
}

async function connectWith(pickDevice: (bt: Bluetooth) => Promise<BtDevice | null>) {
  const bt = bluetooth();
  if (!bt || snapshot.status !== "disconnected") return;
  set({ status: "connecting", sError: null });
  let chosen: BtDevice | null = null;
  try {
    chosen = await pickDevice(bt);
    if (!chosen) {
      set({ status: "disconnected" });
      return;
    }
    await attach(bt, chosen);
  } catch (error: unknown) {
    // Closing the chooser is not an error worth showing.
    const bCancelled = error instanceof Error && error.name === "NotFoundError";
    if (chosen?.gatt?.connected) chosen.gatt.disconnect();
    if (macAnswer) answerMacRequest(null);
    set({ status: "disconnected", sError: bCancelled ? null : errorText(error) });
    if (!bCancelled) console.warn("Smart cube connect", error);
  }
}

/** Opens the browser's chooser (must run in a tap handler). */
export function connectSmartCube(): Promise<void> {
  return connectWith((bt) => chooseDevice(bt));
}

/** Connects the cube used last without the chooser where the browser allows it, else opens the chooser. */
export function reconnectSmartCube(): Promise<void> {
  const remembered = readRemembered();
  const bt = bluetooth();
  if (!remembered || !bt?.getDevices) return connectSmartCube();
  // getDevices() has no user activation to lose; the chooser fallback runs in the same tap.
  const pKnown = bt.getDevices().then((a) => a.find((d) => d.id === remembered.sId) ?? null);
  return connectWith(async (bt2) => (await pKnown) ?? chooseDevice(bt2));
}

export function disconnectSmartCube(bForget = false) {
  const current = link;
  if (current) current.disconnect();
  if (device?.gatt?.connected) device.gatt.disconnect();
  dropLink();
  if (bForget) writeJson(S_REMEMBER_KEY, null);
  set({ bRemembered: bForget ? false : snapshot.bRemembered, sDeviceName: bForget ? null : snapshot.sDeviceName });
}

/** "My cube is solved": tells the cube and the tracker (after missed turns or a cube that lost count). */
export function resetSmartCube() {
  link?.resetSolved().catch((error: unknown) => console.warn("Smart cube reset", error));
  setTrack(syncSolved(track));
}

/** The scramble to follow (null: only solved detection); the timer screen sets it for 3x3, OH and 3BLD. */
export function setSmartCubeScramble(sScramble: string | null, options: TrackOptions = {}) {
  let next: TrackState = { ...track, goal: options.goal };
  const bYellow = options.bYellowTop ?? false;
  if (bYellow !== bYellowTop) {
    bYellowTop = bYellow;
    // The same cube seen in the other frame: replay its turns since it was solved.
    let model = solvedState();
    for (const move of aSinceSolved) {
      const m = toFrame(move);
      model = applyFaceTurn(model, m.face, m.n);
    }
    next = { ...next, model };
  }
  setTrack(setScramble(next, sScramble));
}

export function onSmartCubeEvent(listener: (event: SmartCubeTimerEvent) => void): () => void {
  timerListeners.add(listener);
  return () => timerListeners.delete(listener);
}

function subscribe(listener: () => void): () => void {
  if (!bProbed) {
    bProbed = true;
    const bRemembered = readRemembered() !== null;
    // Deferred: listeners must not be called synchronously inside subscribe.
    if (bRemembered) queueMicrotask(() => set({ bRemembered }));
  }
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const serverSnapshot: SmartCubeSnapshot = snapshot;

export function useSmartCube(): SmartCubeSnapshot {
  return useSyncExternalStore(subscribe, () => snapshot, () => serverSnapshot);
}

/** Where a smart cube drives the timer (user request: 3x3, OH and 3BLD): "timed" = turn starts, solved stops; "bld" = solved stops. */
export function smartCubeMode(session: { event?: string; type?: string } | null): "timed" | "bld" | null {
  if (!session || session.type === "timeronly") return null;
  if (session.event === "333" || session.event === "333oh") return "timed";
  return session.event === "333bf" ? "bld" : null;
}
