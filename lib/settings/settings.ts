import { useSyncExternalStore } from "react";
import type { TimePrecision } from "@/lib/timer/time";
import * as z from "zod/mini";
import { A_EVENT_IDS } from "@/lib/scramble/events";
import { defaultSessionSettings } from "@/lib/db/schema";
import { S_SETTINGS_KEY } from "./storageKey";
import { A_SYNCED_KEYS, defaultSettings, parseSettings, type Settings } from "./schema";

/*
 * Global (device) settings in localStorage, as in CubeTime (inspection, hold time and timer mode are
 * global there too; until package 3 they were per session and are copied once, see
 * `sessionValuesToGlobal`). Data from storage is validated with Zod; invalid fields fall back to
 * their defaults instead of breaking the app.
 */

export {
  A_APPEARANCE_KEYS,
  A_BACKGROUND_KEYS,
  A_GENERAL_KEYS,
  A_SYNCED_KEYS,
  defaultSettings,
  parseSettings,
  type Settings,
} from "./schema";
export { S_SETTINGS_KEY } from "./storageKey";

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
  eventId: z.catch(z.optional(z.enum(A_EVENT_IDS)), undefined),
  nHoldMs: z.catch(z.optional(z.number().check(z.int(), z.gte(0), z.lte(1000))), undefined),
  bInspection: z.catch(z.optional(z.boolean()), undefined),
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
    // Another tab (or the installed app next to a tab) saved settings: take them over, or the next change
    // here would write this tab's old copy over them. "key: null" = the whole storage was cleared.
    window.addEventListener("storage", (e) => {
      if (e.key !== S_SETTINGS_KEY && e.key !== null) return;
      current = keepReferences(current, readStorage());
      for (const listener of listeners) listener();
    });
  }
  return current;
}

/**
 * Object values (bldScrambleSpec) are new objects after every parse: an unchanged one keeps its old
 * reference, so it neither counts as a change (sync) nor re-runs effects that depend on it.
 */
function keepReferences(before: Settings, next: Settings): Settings {
  let out = next;
  for (const sKey of Object.keys(next) as (keyof Settings)[]) {
    const value = next[sKey];
    if (typeof value === "object" && value !== null && JSON.stringify(value) === JSON.stringify(before[sKey])) out = { ...out, [sKey]: before[sKey] };
  }
  return out;
}

export function getServerSettings(): Settings {
  return defaultSettings;
}

export function subscribeSettings(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Updates settings; returns false if they could not be persisted (still applied in memory). A change
 * of a synced setting is stamped and marked for upload, unless it came from the sync (bRemote).
 */
export function updateSettings(patch: Partial<Settings>, options: { bRemote?: boolean } = {}): boolean {
  const before = getSettings();
  let next = keepReferences(before, parseSettings({ ...before, ...patch }));
  if (!options.bRemote && A_SYNCED_KEYS.some((sKey) => next[sKey] !== before[sKey])) {
    next = { ...next, nSettingsUpdatedAt: Math.max(Date.now(), before.nSettingsUpdatedAt + 1), bSettingsDirty: true };
  }
  current = next;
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
export function usePrecision(): TimePrecision {
  return useSyncExternalStore(subscribeSettings, getSettings, getServerSettings).nTimesDp;
}

/** Value for html[data-theme]: null follows the system appearance. */
export function themeOf(settings: Pick<Settings, "bOverrideAppearance" | "bDarkMode">): "light" | "dark" | null {
  if (!settings.bOverrideAppearance) return null;
  return settings.bDarkMode ? "dark" : "light";
}
