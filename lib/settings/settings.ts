import { useSyncExternalStore } from "react";
import { z } from "zod";
import { A_EVENT_IDS } from "@/lib/scramble/events";
import { defaultSessionSettings } from "@/lib/db/schema";
import { S_SETTINGS_KEY } from "./storageKey";

/*
 * Global (device) settings in localStorage. Per-session settings (hold time,
 * inspection, manual entry) live in the session record in IndexedDB.
 * Data from storage is validated with Zod; invalid fields fall back to their
 * defaults instead of breaking the app.
 */

export const settingsSchema = z.object({
  activeSessionId: z.string().max(64).nullable().catch(null),
  bInstallHintDismissed: z.boolean().catch(false),
  bInspectionCountdown: z.boolean().catch(false),
  inspectionAlert: z.enum(["voice", "beep", "off"]).catch("voice"),
  /** CubeTime "Show Cancel Inspection" (default on): a Cancel button under the inspection time. */
  bShowCancelInspection: z.boolean().catch(true),
  bHideTimeWhileRunning: z.boolean().catch(false),
  bShowScrambleImage: z.boolean().catch(true),
  bShowStatsOnTimer: z.boolean().catch(true),
  nScrambleFontSize: z.number().int().min(12).max(40).catch(18),
  /** "Times Displayed To" (CubeTime): decimal places for times; raw times are stored in ms. */
  nTimesDp: z.union([z.literal(2), z.literal(3)]).catch(3),
  /** CubeTime "Show zen mode button" (default off) and "Show Confetti" (default on). */
  bShowZenMode: z.boolean().catch(false),
  bShowConfetti: z.boolean().catch(true),
  /** CubeTime "Override System Appearance" + "Dark Mode". */
  bOverrideAppearance: z.boolean().catch(false),
  bDarkMode: z.boolean().catch(true),
});

export type Settings = z.infer<typeof settingsSchema>;

export const defaultSettings: Settings = settingsSchema.parse({});

export { S_SETTINGS_KEY } from "./storageKey";

export function parseSettings(raw: unknown): Settings {
  const input = typeof raw === "object" && raw !== null ? raw : {};
  return settingsSchema.parse(input);
}

const legacySchema = z.object({
  eventId: z.enum(A_EVENT_IDS).optional().catch(undefined),
  nHoldMs: z.number().int().min(0).max(1000).optional().catch(undefined),
  bInspection: z.boolean().optional().catch(undefined),
});

export interface LegacySessionValues {
  event?: (typeof A_EVENT_IDS)[number];
  settings?: { nHoldMs: number; bInspection: boolean; bManualEntry: boolean };
}

/** Phase 1 stored event, hold time and inspection globally; used once for the first session. */
export function parseLegacySessionValues(raw: unknown): LegacySessionValues {
  const parsed = legacySchema.safeParse(typeof raw === "object" && raw !== null ? raw : {});
  if (!parsed.success) return {};
  const { eventId, nHoldMs, bInspection } = parsed.data;
  return {
    ...(eventId ? { event: eventId } : {}),
    settings: { nHoldMs: nHoldMs ?? defaultSessionSettings.nHoldMs, bInspection: bInspection ?? false, bManualEntry: false },
  };
}

export function readLegacySessionValues(): LegacySessionValues {
  try {
    const sRaw = window.localStorage.getItem(S_SETTINGS_KEY);
    return sRaw ? parseLegacySessionValues(JSON.parse(sRaw)) : {};
  } catch (error: unknown) {
    console.error("Could not read Phase 1 settings:", error);
    return {};
  }
}

let current: Settings = defaultSettings;
let bLoaded = false;
const listeners = new Set<() => void>();

function readStorage(): Settings {
  try {
    const sRaw = window.localStorage.getItem(S_SETTINGS_KEY);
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
    window.localStorage.setItem(S_SETTINGS_KEY, JSON.stringify(current));
    return true;
  } catch (error: unknown) {
    console.error("Could not save settings:", error);
    return false;
  }
}

/** Display precision for times, for components. */
export function usePrecision(): 2 | 3 {
  return useSyncExternalStore(subscribeSettings, getSettings, getServerSettings).nTimesDp;
}

/** Value for html[data-theme]: null follows the system appearance. */
export function themeOf(settings: Pick<Settings, "bOverrideAppearance" | "bDarkMode">): "light" | "dark" | null {
  if (!settings.bOverrideAppearance) return null;
  return settings.bDarkMode ? "dark" : "light";
}
