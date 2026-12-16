/**
 * Bluetooth timer connection (GAN Smart Timer, GAN Halo Smart Timer) over Web Bluetooth. Web Bluetooth
 * exists in Chromium browsers (Android, desktop) and in Bluefy on iOS; Safari and Firefox lack it, so
 * every control for it stays hidden there (`useBtTimer().bSupported`). The connection is per tab and
 * lives as long as the page; a timer connected before is reconnected silently where the browser allows it.
 */
import { useSyncExternalStore } from "react";
import { parseGanPacket, S_GAN_SERVICE, S_GAN_STATE_CHARACTERISTIC, type GanPacket } from "@/lib/timer/ganProtocol";

// The subset of Web Bluetooth used here (TypeScript's DOM types do not include it).
interface BtCharacteristic extends EventTarget {
  value?: DataView;
  startNotifications(): Promise<BtCharacteristic>;
}
interface BtServer {
  connected: boolean;
  connect(): Promise<BtServer>;
  disconnect(): void;
  getPrimaryService(sUuid: string): Promise<{ getCharacteristic(sUuid: string): Promise<BtCharacteristic> }>;
}
interface BtDevice extends EventTarget {
  id: string;
  name?: string;
  gatt?: BtServer;
}
interface Bluetooth {
  /** Missing in some iOS Bluetooth browsers (e.g. older WebBLE versions): then the API is taken as available. */
  getAvailability?: () => Promise<boolean>;
  requestDevice(options: { filters: { namePrefix: string }[]; optionalServices: string[] }): Promise<BtDevice>;
  getDevices?: () => Promise<BtDevice[]>;
}

type BtStatus = "disconnected" | "connecting" | "connected";

/** Why Bluetooth can or cannot be used: still checking, usable, no Web Bluetooth in this browser, no adapter. */
export type BtSupport = "checking" | "ok" | "no-api" | "no-adapter";

export interface BtTimerSnapshot {
  /** Web Bluetooth exists and the device has a Bluetooth adapter. */
  bSupported: boolean;
  support: BtSupport;
  status: BtStatus;
  sDeviceName: string | null;
  /** A timer was connected on this device before (the timer screen then offers a quick reconnect). */
  bRemembered: boolean;
  sError: string | null;
}

/** t: event.timeStamp of the notification (same clock as performance.now()). */
export type BtTimerListener = (packet: GanPacket, t: number) => void;

const S_REMEMBER_KEY = "timeroni.btTimer";

let snapshot: BtTimerSnapshot = { bSupported: false, support: "checking", status: "disconnected", sDeviceName: null, bRemembered: false, sError: null };
const listeners = new Set<() => void>();
const packetListeners = new Set<BtTimerListener>();
let device: BtDevice | null = null;
let bProbed = false;

function bluetooth(): Bluetooth | null {
  if (typeof navigator === "undefined") return null;
  const bt = (navigator as Navigator & { bluetooth?: Bluetooth }).bluetooth;
  return bt && typeof bt.requestDevice === "function" ? bt : null;
}

function set(patch: Partial<BtTimerSnapshot>) {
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

function writeRemembered(sId: string | null) {
  try {
    if (sId === null) localStorage.removeItem(S_REMEMBER_KEY);
    else localStorage.setItem(S_REMEMBER_KEY, sId);
  } catch {
    // Storage blocked: the quick reconnect is only a convenience, the connection itself works.
  }
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Checks support once (needs the browser) and tries the silent reconnect. */
function probe() {
  if (bProbed) return;
  bProbed = true;
  const bt = bluetooth();
  if (!bt) {
    // Deferred: probe() runs inside subscribe, where listeners must not be called synchronously.
    queueMicrotask(() => set({ support: "no-api" }));
    return;
  }
  void (bt.getAvailability ? bt.getAvailability() : Promise.resolve(true))
    .then((bAvailable) => {
      set({ bSupported: bAvailable, support: bAvailable ? "ok" : "no-adapter", bRemembered: bAvailable && readRemembered() !== null });
      if (bAvailable) void reconnectSilently(bt);
    })
    .catch((error: unknown) => {
      set({ support: "no-adapter" });
      console.warn("Bluetooth availability", error);
    });
}

/** Reconnects a timer the user allowed before, without the chooser (Chrome with getDevices()). */
async function reconnectSilently(bt: Bluetooth) {
  const sId = readRemembered();
  if (!sId || !bt.getDevices) return;
  try {
    const known = (await bt.getDevices()).find((d) => d.id === sId);
    if (known && snapshot.status === "disconnected") await attach(known);
  } catch (error: unknown) {
    // Out of range or switched off: the user connects by hand.
    set({ status: "disconnected" });
    console.warn("Bluetooth reconnect", error);
  }
}

function onNotification(e: Event) {
  const view = (e.target as BtCharacteristic).value;
  if (!view) return;
  const packet = parseGanPacket(new Uint8Array(view.buffer, view.byteOffset, view.byteLength));
  if (!packet) return;
  for (const listener of packetListeners) listener(packet, e.timeStamp);
}

function onDisconnected() {
  device = null;
  set({ status: "disconnected" });
}

async function attach(next: BtDevice) {
  if (!next.gatt) throw new Error("This device has no Bluetooth services.");
  set({ status: "connecting", sError: null });
  const server = await next.gatt.connect();
  const service = await server.getPrimaryService(S_GAN_SERVICE);
  const characteristic = await service.getCharacteristic(S_GAN_STATE_CHARACTERISTIC);
  characteristic.addEventListener("characteristicvaluechanged", onNotification);
  await characteristic.startNotifications();
  next.addEventListener("gattserverdisconnected", onDisconnected);
  device = next;
  writeRemembered(next.id);
  set({ status: "connected", sDeviceName: next.name ?? "GAN Timer", bRemembered: true });
}

/** Opens the browser's device chooser (must run in a tap handler). */
export async function connectBtTimer(): Promise<void> {
  const bt = bluetooth();
  if (!bt || snapshot.status !== "disconnected") return;
  try {
    const chosen = await bt.requestDevice({
      filters: [{ namePrefix: "GAN" }, { namePrefix: "Gan" }, { namePrefix: "gan" }],
      optionalServices: [S_GAN_SERVICE],
    });
    await attach(chosen);
  } catch (error: unknown) {
    // Closing the chooser is not an error worth showing.
    const bCancelled = error instanceof Error && error.name === "NotFoundError";
    set({ status: "disconnected", sError: bCancelled ? null : errorText(error) });
  }
}

/** Disconnects; bForget also drops the quick reconnect on the timer screen. */
export function disconnectBtTimer(bForget = false) {
  const current = device;
  device = null;
  if (current) {
    current.removeEventListener("gattserverdisconnected", onDisconnected);
    if (current.gatt?.connected) current.gatt.disconnect();
  }
  if (bForget) writeRemembered(null);
  set({ status: "disconnected", bRemembered: bForget ? false : snapshot.bRemembered });
}

export function onBtTimerPacket(listener: BtTimerListener): () => void {
  packetListeners.add(listener);
  return () => packetListeners.delete(listener);
}

function subscribe(listener: () => void): () => void {
  probe();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const serverSnapshot: BtTimerSnapshot = { bSupported: false, support: "checking", status: "disconnected", sDeviceName: null, bRemembered: false, sError: null };

export function useBtTimer(): BtTimerSnapshot {
  return useSyncExternalStore(subscribe, () => snapshot, () => serverSnapshot);
}
