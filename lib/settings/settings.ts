import { z } from "zod";
import { A_EVENT_IDS } from "@/lib/scramble/events";

/*
 * Phase 1: settings live in localStorage. Phase 2 moves the per-session part
 * into the session record. Data from storage is validated with Zod; invalid
 * fields fall back to their defaults instead of breaking the app.
 */

export const settingsSchema = z.object({
  eventId: z.enum(A_EVENT_IDS).catch("333"),
  nHoldMs: z.number().int().min(0).max(1000).catch(300),
  bInspection: z.boolean().catch(false),
  bInspectionCountdown: z.boolean().catch(false),
  inspectionAlert: z.enum(["voice", "beep", "off"]).catch("voice"),
  bHideTimeWhileRunning: z.boolean().catch(false),
  bShowScrambleImage: z.boolean().catch(true),
  nScrambleFontSize: z.number().int().min(12).max(40).catch(18),
});

export type Settings = z.infer<typeof settingsSchema>;

export const defaultSettings: Settings = settingsSchema.parse({});

const S_KEY = "timeroni.settings.v1";

export function parseSettings(raw: unknown): Settings {
  const input = typeof raw === "object" && raw !== null ? raw : {};
  return settingsSchema.parse(input);
}

let current: Settings = defaultSettings;
let bLoaded = false;
const listeners = new Set<() => void>();

function readStorage(): Settings {
  try {
    const sRaw = window.localStorage.getItem(S_KEY);
    return sRaw ? parseSettings(JSON.parse(sRaw)) : defaultSettings;
  } catch (error: unknown) {
    console.error("Could not read settings, using defaults:", error);
    return defaultSettings;
  }
}

export function getSettings(): Settings {
  if (!bLoaded && typeof window !== "undefined") {
    current = readStorage();
    bLoaded = true;
  }
  return current;
}

export function getServerSettings(): Settings {
  return defaultSettings;
}

export function subscribeSettings(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Updates settings; returns false if they could not be persisted (still applied in memory). */
export function updateSettings(patch: Partial<Settings>): boolean {
  current = parseSettings({ ...getSettings(), ...patch });
  for (const listener of listeners) listener();
  try {
    window.localStorage.setItem(S_KEY, JSON.stringify(current));
    return true;
  } catch (error: unknown) {
    console.error("Could not save settings:", error);
    return false;
  }
}
