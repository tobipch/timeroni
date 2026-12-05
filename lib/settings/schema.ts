import { z } from "zod";
import { bldSpecSchema } from "../scramble/bldScrambles";
import { A_THEME_IDS } from "./themes";
import { goalsSchema } from "../goals/goals";

/*
 * The settings model without React (also used by server code, e.g. the sync API). Data from
 * storage is validated with Zod; invalid fields fall back to their defaults.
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
  /**
   * BLD helper (user pick): Speffz memo letters under 3BLD scrambles. Off by default (user request); the
   * key was renamed from bShowBldMemo so the "on" stored by the first version does not linger.
   */
  bShowBldMemoLetters: z.boolean().catch(false),
  /** BLD helper scrambles (csTimer's tool): the conditions of the "BLD helper" scramble type. */
  bldScrambleSpec: bldSpecSchema,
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
  /** CubeTime "Font Casualness" (Recursive CASL axis, 0-1) and "Cursive Font" (CRSV axis). */
  nFontCasual: z.number().transform(clamp(0, 1)).catch(0),
  bFontCursive: z.boolean().catch(false),
  /** CubeTime "Gradient": static blue (default) or dynamic (changes with the time of day). */
  bStaticGradient: z.boolean().catch(true),
  /** Theme preset (user request): colours of gradient, accent and (Swisscubing) background, lib/settings/themes.ts. */
  themePreset: z.enum(A_THEME_IDS).catch("timeroni"),
  /**
   * Background image (user request, as csTimer): the picture itself is in IndexedDB on this device
   * (lib/platform/backgroundImage.ts); these are its display options, device state (not synced).
   */
  bBgImage: z.boolean().catch(false),
  nBgDim: z.number().int().transform(clamp(0, 85)).catch(45),
  nBgBlur: z.number().int().transform(clamp(0, 24)).catch(4),
  nBgCardOpacity: z.number().int().transform(clamp(20, 100)).catch(70),
  bgScope: z.enum(["timer", "all"]).catch("timer"),
  bGraphGlow: z.boolean().catch(true),
  bGraphAnimation: z.boolean().catch(true),
  /** "Times Displayed To" (CubeTime): decimal places for times; raw times are stored in ms. */
  nTimesDp: z.union([z.literal(2), z.literal(3)]).catch(3),
  /** "Day Starts At" (hours after midnight): daily stats and goals count a late session to the day before. */
  nDayStartHour: z.number().int().transform(clamp(0, 6)).catch(0),
  /** Goals tool (lib/goals/goals.ts); synced, not part of a reset. */
  goals: goalsSchema,
  /** Record crowns (user request): NR / CR / WR crowns and pop-ups; the country from the WCA profile, or picked (ISO code). */
  bRecordCrowns: z.boolean().catch(true),
  sRecordCountry: z.string().regex(/^([A-Z]{2})?$/).catch(""),
  /** CubeTime "Show zen mode button" (default off) and "Show Confetti" (default on). */
  bShowZenMode: z.boolean().catch(false),
  bShowConfetti: z.boolean().catch(true),
  /** CubeTime "Override System Appearance" + "Dark Mode". */
  bOverrideAppearance: z.boolean().catch(false),
  bDarkMode: z.boolean().catch(true),
  /** Backup reminder (spec): last full Timeroni backup and the time from which the reminder may show (0 = not set). */
  nLastBackupAt: z.number().int().min(0).catch(0),
  nBackupReminderAt: z.number().int().min(0).catch(0),
  /** Sync (spec): when the synced settings last changed here, and whether that change is not uploaded yet. */
  nSettingsUpdatedAt: z.number().int().min(0).catch(0),
  bSettingsDirty: z.boolean().catch(false),
});

export type Settings = z.infer<typeof settingsSchema>;

export const defaultSettings: Settings = settingsSchema.parse({});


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
  "bShowBldMemoLetters",
  "bShowStatsOnTimer",
  "bShowZenMode",
  "bPromptDelete",
  "bHaptics",
  "nGestureDistance",
  "nTimesDp",
  "nTimeTrendShow",
  "nDayStartHour",
  "bRecordCrowns",
  "sRecordCountry",
] as const satisfies readonly (keyof Settings)[];
export const A_APPEARANCE_KEYS = [
  "themePreset",
  "bStaticGradient",
  "bShowConfetti",
  "bOverrideAppearance",
  "bDarkMode",
  "nScrambleFontSize",
  "nFontWeight",
  "nFontCasual",
  "bFontCursive",
  "bGraphGlow",
  "bGraphAnimation",
] as const satisfies readonly (keyof Settings)[];

/** Display options of the background image (device state; "Remove Image" / its own reset). */
export const A_BACKGROUND_KEYS = ["nBgDim", "nBgBlur", "nBgCardOpacity", "bgScope"] as const satisfies readonly (keyof Settings)[];

/** Settings that follow the user to other devices (General and Appearance; not device state). */
export const A_SYNCED_KEYS = [...A_GENERAL_KEYS, ...A_APPEARANCE_KEYS, "bldScrambleSpec", "goals"] as const;

