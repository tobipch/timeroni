import * as z from "zod/mini";
import { bldSpecSchema } from "../scramble/bldScrambles";
import { stepSpecSchema } from "../scramble/stepSpec";
import { A_THEME_IDS } from "./themes";
import { goalsSchema } from "../goals/goals";
import { bldTrainerSchema } from "../algs/bldScheme";
import { splitOhAlgs } from "../algs/setNames";
import { learnStateSchema, N_MAX_NEW_PER_DAY } from "../algs/learn";

/*
 * The settings model without React (also used by server code, e.g. the sync API). Data from
 * storage is validated with Zod; invalid fields fall back to their defaults.
 */

/** Invalid entries are dropped one by one, never the whole map. */
export const algEditsSchema = z.catch(
  z.pipe(
    z.record(z.string(), z.unknown()),
    z.transform((m) =>
      Object.fromEntries(
        Object.entries(m)
          .filter((e): e is [string, string] => /^[a-z0-9]{2,8}:.{1,32}$/.test(e[0]) && typeof e[1] === "string" && e[1].trim().length > 0 && e[1].length <= 300)
          .slice(0, 8000),
      ),
    ),
  ),
  {},
);

const clamp = (nMin: number, nMax: number) => (n: number) => Math.min(nMax, Math.max(nMin, n));

export const settingsSchema = z.object({
  activeSessionId: z.catch(z.nullable(z.string().check(z.maxLength(64))), null),
  /** Sessions activated on this device, most recent first (quick switch on the Sessions tab; not synced). */
  aRecentSessionIds: z.catch(z.array(z.string().check(z.maxLength(64))).check(z.maxLength(20)), []),
  /** Install banner snooze on this device (not synced): number of X taps, hidden until this time (ms). */
  nInstallHintDismissals: z.catch(z.number().check(z.int(), z.nonnegative()), 0),
  nInstallHintHiddenUntil: z.catch(z.number().check(z.nonnegative()), 0),
  /** Setup banner in the installed app, snoozed like the install banner (not synced). */
  nSetupHintDismissals: z.catch(z.number().check(z.int(), z.nonnegative()), 0),
  nSetupHintHiddenUntil: z.catch(z.number().check(z.nonnegative()), 0),
  /** True once the per-session timer values were copied into these global settings. */
  bSessionValuesMigrated: z.catch(z.boolean(), false),
  // General (CubeTime defaults).
  bInspection: z.catch(z.boolean(), false),
  bInspectionCountdown: z.catch(z.boolean(), false),
  /** CubeTime "Show Cancel Inspection" (default on): a Cancel button under the inspection time. */
  bShowCancelInspection: z.catch(z.boolean(), true),
  inspectionAlert: z.catch(z.enum(["voice", "beep", "off"]), "voice"),
  nHoldMs: z.catch(z.pipe(z.number().check(z.int()), z.transform(clamp(0, 1000))), 500),
  timerMode: z.catch(z.enum(["timer", "typing"]), "timer"),
  /** "Timer Update": decimals while running, -1 = none ("..."). */
  nTimerUpdate: z.catch(z.union([z.literal(-1), z.literal(0), z.literal(1), z.literal(2), z.literal(3)]), 3),
  bShowScrambleImage: z.catch(z.boolean(), true),
  /**
   * Size of the scramble image on the timer (user request 2026-12-20, "make it bigger"): small = the first
   * 120 px card, medium (default) = 150 px and wider than the stats card, large = a 210 px full-width card above a
   * one-row stats card.
   */
  scrambleImageSize: z.catch(z.enum(["small", "medium", "large"]), "medium"),
  /**
   * BLD helper (user pick): Speffz memo letters under 3BLD scrambles. Off by default (user request); the
   * key was renamed from bShowBldMemo so the "on" stored by the first version does not linger.
   */
  bShowBldMemoLetters: z.catch(z.boolean(), false),
  /** BLD helper scrambles (csTimer's tool): the conditions of the "BLD helper" scramble type. */
  bldScrambleSpec: bldSpecSchema,
  /** "X moves to a step" scramble choices per puzzle (lib/scramble/stepSpec.ts). */
  stepScrambleSpec: stepSpecSchema,
  bShowStatsOnTimer: z.catch(z.boolean(), true),
  /**
   * "Show Solve Deletion Prompt". CubeTime defaults to off; on here because the user asked for the
   * confirmation on swipe left (user decision).
   */
  bPromptDelete: z.catch(z.boolean(), true),
  bHaptics: z.catch(z.boolean(), true),
  nGestureDistance: z.catch(z.pipe(z.number().check(z.int()), z.transform(clamp(20, 300))), 50),
  /**
   * "Time Trend Show" (CubeTime): solves in the old stats trend. No longer shown or used since the Stats
   * redesign (2026-12-21, the trend covers the whole session); kept so stored and synced settings stay valid.
   */
  nTimeTrendShow: z.catch(z.union([z.literal(25), z.literal(50), z.literal(80), z.literal(100), z.literal(200)]), 80),
  // Appearance.
  nScrambleFontSize: z.catch(z.pipe(z.number().check(z.int()), z.transform(clamp(15, 36))), 18),
  nFontWeight: z.catch(z.pipe(z.number().check(z.int()), z.transform(clamp(300, 800))), 516),
  /** CubeTime "Font Casualness" (Recursive CASL axis, 0-1) and "Cursive Font" (CRSV axis). */
  nFontCasual: z.catch(z.pipe(z.number(), z.transform(clamp(0, 1))), 0),
  bFontCursive: z.catch(z.boolean(), false),
  /** CubeTime "Gradient": static blue (default) or dynamic (changes with the time of day). */
  bStaticGradient: z.catch(z.boolean(), true),
  /** Theme preset (user request): colours of gradient, accent and (Swisscubing) background, lib/settings/themes.ts. */
  themePreset: z.catch(z.enum(A_THEME_IDS), "timeroni"),
  /**
   * Background image (user request, as csTimer): the picture itself is in IndexedDB on this device
   * (lib/platform/backgroundImage.ts); these are its display options, device state (not synced).
   */
  bBgImage: z.catch(z.boolean(), false),
  nBgDim: z.catch(z.pipe(z.number().check(z.int()), z.transform(clamp(0, 85))), 45),
  nBgBlur: z.catch(z.pipe(z.number().check(z.int()), z.transform(clamp(0, 24))), 4),
  nBgCardOpacity: z.catch(z.pipe(z.number().check(z.int()), z.transform(clamp(20, 100))), 70),
  bgScope: z.catch(z.enum(["timer", "all"]), "timer"),
  bGraphGlow: z.catch(z.boolean(), true),
  bGraphAnimation: z.catch(z.boolean(), true),
  /** "Times Displayed To" (CubeTime): decimal places for times; raw times are stored in ms. */
  nTimesDp: z.catch(z.union([z.literal(2), z.literal(3)]), 3),
  /** "Day Starts At" (hours after midnight): daily stats and goals count a late session to the day before. */
  nDayStartHour: z.catch(z.pipe(z.number().check(z.int()), z.transform(clamp(0, 6))), 0),
  /** Goals tool (lib/goals/goals.ts); synced, not part of a reset. */
  goals: goalsSchema,
  /** Alg Trainer: the user's own algorithm per case ("set:case", One Handed "ohpll:T"); synced and in the backup. */
  algEdits: algEditsSchema,
  /** algEdits holds One Handed apart from 3x3 (splitOhAlgs); synced, as settings of an older version lack it. */
  bOhAlgsSplit: z.catch(z.boolean(), false),
  /** Alg Trainer, Learn: progress per case ("set:case") and new cases per day; synced, merged per case, in the backup. */
  algLearn: learnStateSchema,
  nLearnPerDay: z.catch(z.pipe(z.number().check(z.int()), z.transform(clamp(0, N_MAX_NEW_PER_DAY))), 2),
  /** Alg Trainer, 3BLD sets: order of the buffers and own letters (lib/algs/bldScheme.ts); synced. */
  bldTrainer: bldTrainerSchema,
  /** Record crowns (user request): NR / CR / WR crowns and pop-ups; the country from the WCA profile, or picked (ISO code). */
  bRecordCrowns: z.catch(z.boolean(), true),
  sRecordCountry: z.catch(z.string().check(z.regex(/^([A-Z]{2})?$/)), ""),
  /** Medals (user request 2026-12-27): the pop-up on the timer when a solve upgrades one; off by default. */
  bMedalsOnTimer: z.catch(z.boolean(), false),
  /** CubeTime "Show zen mode button" (default off) and "Show Confetti" (default on). */
  bShowZenMode: z.catch(z.boolean(), false),
  /** Keyboard button on the timer that switches Timer Mode (user feedback 2026-12-28); off by default (user decision). */
  bShowTypingButton: z.catch(z.boolean(), false),
  bShowConfetti: z.catch(z.boolean(), true),
  /** Easter egg "13 Sterne" (lib/stars/emojiDigits.ts): numbers as emojis; only on this device, not synced. */
  bThirteenStars: z.catch(z.boolean(), false),
  /** CubeTime "Override System Appearance" + "Dark Mode"; one button in Settings: Dark, Light, System. */
  bOverrideAppearance: z.catch(z.boolean(), false),
  bDarkMode: z.catch(z.boolean(), true),
  /** Backup reminder (spec): last full Timeroni backup and the time from which the reminder may show (0 = not set). */
  nLastBackupAt: z.catch(z.number().check(z.int(), z.gte(0)), 0),
  nBackupReminderAt: z.catch(z.number().check(z.int(), z.gte(0)), 0),
  /** Sync (spec): when the synced settings last changed here, and whether that change is not uploaded yet. */
  nSettingsUpdatedAt: z.catch(z.number().check(z.int(), z.gte(0)), 0),
  bSettingsDirty: z.catch(z.boolean(), false),
});

export type Settings = z.infer<typeof settingsSchema>;

export const defaultSettings: Settings = parseSettings({});


export function parseSettings(raw: unknown): Settings {
  const input: Record<string, unknown> = typeof raw === "object" && raw !== null ? { ...raw } : {};
  // Before package 3: "Hide time while solving" became "Timer Update: None".
  if (input.bHideTimeWhileRunning === true && input.nTimerUpdate === undefined) input.nTimerUpdate = -1;
  const settings = settingsSchema.parse(input);
  return settings.bOhAlgsSplit ? settings : { ...settings, algEdits: splitOhAlgs(settings.algEdits), bOhAlgsSplit: true };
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
  "bShowTypingButton",
  "bPromptDelete",
  "bHaptics",
  "nGestureDistance",
  "nTimesDp",
  "nTimeTrendShow",
  "nDayStartHour",
  "bRecordCrowns",
  "sRecordCountry",
  "bMedalsOnTimer",
] as const satisfies readonly (keyof Settings)[];
export const A_APPEARANCE_KEYS = [
  "themePreset",
  "bStaticGradient",
  "bShowConfetti",
  "scrambleImageSize",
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

/** Timer Mode stays on the device: typing at the computer, the touch timer on the phone (user feedback 2026-12-28). */
const isSyncedKey = (sKey: (typeof A_GENERAL_KEYS)[number]): sKey is Exclude<(typeof A_GENERAL_KEYS)[number], "timerMode"> => sKey !== "timerMode";

/** Settings that follow the user to other devices (General and Appearance; not device state). */
export const A_SYNCED_KEYS = [...A_GENERAL_KEYS.filter(isSyncedKey), ...A_APPEARANCE_KEYS, "bldScrambleSpec", "stepScrambleSpec", "goals", "algEdits", "bOhAlgsSplit", "algLearn", "nLearnPerDay", "bldTrainer"] as const;

