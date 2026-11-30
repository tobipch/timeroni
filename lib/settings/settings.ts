import { useSyncExternalStore } from "react";
import { z } from "zod";
import { A_EVENT_IDS } from "@/lib/scramble/events";
import { defaultSessionSettings } from "@/lib/db/schema";
import { S_SETTINGS_KEY } from "./storageKey";

/*
 * Global (device) settings in localStorage, as in CubeTime (inspection, hold time and timer mode are
 * global there too; until package 3 they were per session and are copied once, see
 * `sessionValuesToGlobal`). Data from storage is validated with Zod; invalid fields fall back to
 * their defaults instead of breaking the app.
 */

const clamp = (nMin: number, nMax: number) => (n: number) => Math.min(nMax, Math.max(nMin, n));

export const settingsSchema = z.object({
  activeSessionId: z.string().max(64).nullable().catch(null),
  bInstallHintDismissed: z.boolean().catch(false),
  /** True once the per-session timer values were copied into these global settings. */
  bSessionValuesMigrated: z.boolean().catch(false),
  // General (CubeTime defaults).
  bInspection: z.boolean().catch(false),
  bInspectionCountdown: z.boolean().catch(false),
  /** CubeTime "Show Cancel Inspection" (default on): a Cancel button under the inspection time. */
  bShowCancelInspection: z.boolean().catch(true),
  inspectionAlert: z.enum(["voice", "beep", "off"]).catch("voice"),
  nHoldMs: z.number().int().transform(clamp(0, 1000)).catch(500),
  timerMode: z.enum(["timer", "typing"]).catch("timer"),
  /** "Timer Update": decimals while running, -1 = none ("..."). */
  nTimerUpdate: z.union([z.literal(-1), z.literal(0), z.literal(1), z.literal(2), z.literal(3)]).catch(3),
  bShowScrambleImage: z.boolean().catch(true),
  bShowStatsOnTimer: z.boolean().catch(true),
  /**
   * "Show Solve Deletion Prompt". CubeTime defaults to off; on here because the user asked for the
   * confirmation on swipe left (user decision).
   */
  bPromptDelete: z.boolean().catch(true),
  bHaptics: z.boolean().catch(true),
  nGestureDistance: z.number().int().transform(clamp(20, 300)).catch(50),
  /** "Time Trend Show": number of solves in the stats time trend. */
  nTimeTrendShow: z.union([z.literal(25), z.literal(50), z.literal(80), z.literal(100), z.literal(200)]).catch(80),
  // Appearance.
  nScrambleFontSize: z.number().int().transform(clamp(15, 36)).catch(18),
  nFontWeight: z.number().int().transform(clamp(300, 800)).catch(516),
  bGraphGlow: z.boolean().catch(true),
  bGraphAnimation: z.boolean().catch(true),
  /** "Times Displayed To" (CubeTime): decimal places for times; raw times are stored in ms. */
  nTimesDp: z.union([z.literal(2), z.literal(3)]).catch(3),
  /** CubeTime "Show zen mode button" (default off) and "Show Confetti" (default on). */
  bShowZenMode: z.boolean().catch(false),
  bShowConfetti: z.boolean().catch(true),
  /** CubeTime "Override System Appearance" + "Dark Mode". */
  bOverrideAppearance: z.boolean().catch(false),
  bDarkMode: z.boolean().catch(true),
  /** Backup reminder (spec): last full Timeroni backup and the time from which the reminder may show (0 = not set). */
  nLastBackupAt: z.number().int().min(0).catch(0),
  nBackupReminderAt: z.number().int().min(0).catch(0),
});

export type Settings = z.infer<typeof settingsSchema>;

export const defaultSettings: Settings = settingsSchema.parse({});

export { S_SETTINGS_KEY } from "./storageKey";

export function parseSettings(raw: unknown): Settings {
  const input: Record<string, unknown> = typeof raw === "object" && raw !== null ? { ...raw } : {};
  // Before package 3: "Hide time while solving" became "Timer Update: None".
  if (input.bHideTimeWhileRunning === true && input.nTimerUpdate === undefined) input.nTimerUpdate = -1;
  return settingsSchema.parse(input);
}

/** Settings reset by "Reset General Settings" and "Reset Appearance Settings" (CubeTime). */
export const A_GENERAL_KEYS = [
  "bInspection",
  "bInspectionCountdown",
  "bShowCancelInspection",
  "inspectionAlert",
  "nHoldMs",
  "timerMode",
  "nTimerUpdate",
  "bShowScrambleImage",
  "bShowStatsOnTimer",
  "bShowZenMode",
  "bPromptDelete",
  "bHaptics",
  "nGestureDistance",
  "nTimesDp",
  "nTimeTrendShow",
] as const satisfies readonly (keyof Settings)[];
export const A_APPEARANCE_KEYS = [
  "bShowConfetti",
  "bOverrideAppearance",
  "bDarkMode",
  "nScrambleFontSize",
  "nFontWeight",
  "bGraphGlow",
  "bGraphAnimation",
] as const satisfies readonly (keyof Settings)[];

/** The default values of the given settings, as a patch for `updateSettings`. */
export function defaultsFor(aKeys: readonly (keyof Settings)[]): Partial<Settings> {
  return Object.fromEntries(aKeys.map((sKey) => [sKey, defaultSettings[sKey]])) as Partial<Settings>;
}

/** The timer values a session had before they became global (copied once). */
export function sessionValuesToGlobal(sessionSettings: { nHoldMs: number; bInspection: boolean; bManualEntry: boolean }): Partial<Settings> {
  return {
    nHoldMs: sessionSettings.nHoldMs,
    bInspection: sessionSettings.bInspection,
    timerMode: sessionSettings.bManualEntry ? "typing" : "timer",
    bSessionValuesMigrated: true,
  };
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
