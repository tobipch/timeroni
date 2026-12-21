import type { Settings } from "@/lib/settings/schema";

/** The Setup tutorial (user request 2026-12-21): the most important settings, options side by side. */

export type SetupPreview =
  | { kind: "timer"; sTime: string; sColor?: "ready" | "warn"; sNote?: string; footer?: "none" | "small" | "medium" | "large"; bChrome?: boolean }
  | { kind: "typing" }
  | { kind: "bluetooth" }
  | { kind: "theme"; theme: "dark" | "light" | "auto" };

export interface SetupOption {
  id: string;
  sLabel: string;
  sSub?: string;
  patch: Partial<Settings>;
  preview: SetupPreview;
  /** Only where the browser has Bluetooth. */
  bNeedsBluetooth?: boolean;
}

export interface SetupQuestion {
  id: "timing" | "inspection" | "hold" | "update" | "decimals" | "image" | "look";
  sTitle: string;
  sText: string;
  aOptions: readonly SetupOption[];
  /** Index of the option the current settings match, or -1. */
  current: (s: Settings) => number;
}

export const A_SETUP: readonly SetupQuestion[] = [
  {
    id: "timing",
    sTitle: "How do you time?",
    sText: "Pick where your times come from.",
    aOptions: [
      { id: "phone", sLabel: "This phone", sSub: "hold and let go", patch: { timerMode: "timer" }, preview: { kind: "timer", sTime: "0.000" } },
      { id: "typing", sLabel: "Type times", sSub: "Stackmat, other timer", patch: { timerMode: "typing" }, preview: { kind: "typing" } },
      { id: "gan", sLabel: "GAN timer", sSub: "Bluetooth", patch: { timerMode: "timer" }, preview: { kind: "bluetooth" }, bNeedsBluetooth: true },
    ],
    current: (s) => (s.timerMode === "typing" ? 1 : 0),
  },
  {
    id: "inspection",
    sTitle: "Inspection?",
    sText: "15 seconds to look at the cube first, as at a competition.",
    aOptions: [
      { id: "off", sLabel: "Off", sSub: "start right away", patch: { bInspection: false }, preview: { kind: "timer", sTime: "0.000" } },
      { id: "on", sLabel: "On", sSub: "WCA, 15 s", patch: { bInspection: true }, preview: { kind: "timer", sTime: "11", sColor: "warn", sNote: "Cancel" } },
    ],
    current: (s) => (s.bInspection ? 1 : 0),
  },
  {
    id: "hold",
    sTitle: "Hold before start",
    sText: "How long you hold until the time turns green.",
    aOptions: [0, 300, 500].map((n) => ({
      id: String(n),
      sLabel: n === 0 ? "Instant" : n === 300 ? "Short" : "Normal",
      sSub: n === 500 ? "0.5 s, default" : `${n / 1000} s`,
      patch: { nHoldMs: n },
      preview: { kind: "timer", sTime: "0.000", sColor: "ready", sNote: `${n / 1000} s` } as const,
    })),
    current: (s) => [0, 300, 500].indexOf(s.nHoldMs),
  },
  {
    id: "update",
    sTitle: "Time while solving",
    sText: "Some find a running clock distracting. The full time shows at the stop.",
    aOptions: [
      { id: "running", sLabel: "Running", patch: { nTimerUpdate: 3 }, preview: { kind: "timer", sTime: "7.243", footer: "none", bChrome: false } },
      { id: "tenths", sLabel: "Tenths", patch: { nTimerUpdate: 1 }, preview: { kind: "timer", sTime: "7.2", footer: "none", bChrome: false } },
      { id: "hidden", sLabel: "Hidden", patch: { nTimerUpdate: -1 }, preview: { kind: "timer", sTime: "...", footer: "none", bChrome: false } },
    ],
    current: (s) => [3, 1, -1].indexOf(s.nTimerUpdate),
  },
  {
    id: "decimals",
    sTitle: "Decimals",
    sText: "How times are shown everywhere.",
    aOptions: [
      { id: "2", sLabel: "2 decimals", sSub: "11.48", patch: { nTimesDp: 2 }, preview: { kind: "timer", sTime: "11.482" } },
      { id: "3", sLabel: "3 decimals", sSub: "11.482", patch: { nTimesDp: 3 }, preview: { kind: "timer", sTime: "11.482" } },
    ],
    current: (s) => (s.nTimesDp === 2 ? 0 : 1),
  },
  {
    id: "image",
    sTitle: "Scramble picture",
    sText: "The drawing of the scrambled cube under the time.",
    aOptions: [
      { id: "none", sLabel: "None", patch: { bShowScrambleImage: false }, preview: { kind: "timer", sTime: "0.000", footer: "none" } },
      { id: "small", sLabel: "Small", patch: { bShowScrambleImage: true, scrambleImageSize: "small" }, preview: { kind: "timer", sTime: "0.000", footer: "small" } },
      { id: "medium", sLabel: "Medium", patch: { bShowScrambleImage: true, scrambleImageSize: "medium" }, preview: { kind: "timer", sTime: "0.000", footer: "medium" } },
      { id: "large", sLabel: "Large", patch: { bShowScrambleImage: true, scrambleImageSize: "large" }, preview: { kind: "timer", sTime: "0.000", footer: "large" } },
    ],
    current: (s) => (s.bShowScrambleImage ? ["small", "medium", "large"].indexOf(s.scrambleImageSize) + 1 : 0),
  },
  {
    id: "look",
    sTitle: "Light or dark?",
    sText: "Auto follows your phone.",
    aOptions: [
      { id: "dark", sLabel: "Dark", patch: { bOverrideAppearance: true, bDarkMode: true }, preview: { kind: "theme", theme: "dark" } },
      { id: "light", sLabel: "Light", patch: { bOverrideAppearance: true, bDarkMode: false }, preview: { kind: "theme", theme: "light" } },
      { id: "auto", sLabel: "Auto", sSub: "like the phone", patch: { bOverrideAppearance: false }, preview: { kind: "theme", theme: "auto" } },
    ],
    current: (s) => (!s.bOverrideAppearance ? 2 : s.bDarkMode ? 0 : 1),
  },
];

/** The options a device can use (GAN only with Bluetooth). */
export function setupOptions(question: SetupQuestion, bBluetooth: boolean): readonly SetupOption[] {
  return question.aOptions.filter((o) => bBluetooth || !o.bNeedsBluetooth);
}
