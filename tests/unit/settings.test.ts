import { defaultBldSpec } from "@/lib/scramble/bldScrambles";
import { defaultStepSpec } from "@/lib/scramble/stepSpec";
import { describe, expect, it, vi } from "vitest";
import {
  A_APPEARANCE_KEYS,
  A_GENERAL_KEYS,
  defaultSettings,
  defaultsFor,
  parseLegacySessionValues,
  parseSettings,
  S_SETTINGS_KEY,
  sessionValuesToGlobal,
  themeOf,
} from "@/lib/settings/settings";
import { S_THEME_SCRIPT } from "@/lib/settings/themeScript";

describe("settings parsing", () => {
  it("defaults (CubeTime's, except the deletion prompt)", () => {
    expect(defaultSettings).toEqual({
      activeSessionId: null,
      aRecentSessionIds: [],
      nInstallHintDismissals: 0,
      nInstallHintHiddenUntil: 0,
      nSetupHintDismissals: 0,
      nSetupHintHiddenUntil: 0,
      bSessionValuesMigrated: false,
      bInspection: false,
      bInspectionCountdown: false,
      bShowCancelInspection: true,
      inspectionAlert: "voice",
      nHoldMs: 500,
      timerMode: "timer",
      nTimerUpdate: 3,
      bShowScrambleImage: true,
      scrambleImageSize: "medium",
      bShowBldMemoLetters: false,
      bldScrambleSpec: defaultBldSpec,
      stepScrambleSpec: defaultStepSpec,
      bShowStatsOnTimer: true,
      bPromptDelete: true,
      bRecordCrowns: true,
      sRecordCountry: "",
      bMedalsOnTimer: false,
      bHaptics: true,
      nGestureDistance: 50,
      nTimeTrendShow: 80,
      nScrambleFontSize: 18,
      nFontWeight: 516,
      nFontCasual: 0,
      bFontCursive: false,
      themePreset: "timeroni",
      bBgImage: false,
      nBgDim: 45,
      nBgBlur: 4,
      nBgCardOpacity: 70,
      bgScope: "timer",
      bStaticGradient: true,
      bGraphGlow: true,
      bGraphAnimation: true,
      nTimesDp: 3,
      nDayStartHour: 0,
      bldTrainer: { aCorners: [], aEdges: [], mLetters: {} },
      goals: [],
      algEdits: {},
      bOhAlgsSplit: true,
      algLearn: {},
      nLearnPerDay: 2,
      bShowZenMode: false,
      bShowTypingButton: false,
      bShowConfetti: true,
      bThirteenStars: false,
      bOverrideAppearance: false,
      bDarkMode: true,
      nLastBackupAt: 0,
      nBackupReminderAt: 0,
      nSettingsUpdatedAt: 0,
      bSettingsDirty: false,
    });
    expect(parseSettings(null)).toEqual(defaultSettings);
    expect(parseSettings("x")).toEqual(defaultSettings);
  });
  it("keeps valid fields, clamps ranges and replaces invalid ones", () => {
    const s = parseSettings({ nScrambleFontSize: 40, nHoldMs: 1500, nGestureDistance: 5, inspectionAlert: "loud", timerMode: "x", extra: 1 });
    expect(s.nScrambleFontSize).toBe(36);
    expect(s.nHoldMs).toBe(1000);
    expect(s.nGestureDistance).toBe(20);
    expect(s.inspectionAlert).toBe("voice");
    expect(s.timerMode).toBe("timer");
    expect(s).not.toHaveProperty("extra");
  });
  it("keeps valid goals and drops invalid ones one by one", () => {
    const goal = { id: "g1", type: "solves", nCount: 30, event: "fto", aSessionIds: ["s1"] };
    expect(parseSettings({ goals: [goal, { id: "bad", type: "nope" }, 5] }).goals).toEqual([goal]);
    expect(parseSettings({ goals: "nope" }).goals).toEqual([]);
    expect(parseSettings({ nDayStartHour: 9 }).nDayStartHour).toBe(6);
  });
  it("migrates 'Hide time while solving' to Timer Update: None", () => {
    expect(parseSettings({ bHideTimeWhileRunning: true }).nTimerUpdate).toBe(-1);
    expect(parseSettings({ bHideTimeWhileRunning: true, nTimerUpdate: 2 }).nTimerUpdate).toBe(2);
    expect(parseSettings({ bHideTimeWhileRunning: false }).nTimerUpdate).toBe(3);
  });
  it("reset groups and session values", () => {
    expect(defaultsFor(A_APPEARANCE_KEYS)).toEqual({
      themePreset: "timeroni",
      bStaticGradient: true,
      bShowConfetti: true,
      scrambleImageSize: "medium",
      bOverrideAppearance: false,
      bDarkMode: true,
      nScrambleFontSize: 18,
      nFontWeight: 516,
      nFontCasual: 0,
      bFontCursive: false,
      bGraphGlow: true,
      bGraphAnimation: true,
    });
    expect(Object.keys(defaultsFor(A_GENERAL_KEYS))).toHaveLength(A_GENERAL_KEYS.length);
    expect(sessionValuesToGlobal({ nHoldMs: 300, bInspection: true, bManualEntry: true })).toEqual({
      nHoldMs: 300,
      bInspection: true,
      timerMode: "typing",
      bSessionValuesMigrated: true,
    });
    expect(sessionValuesToGlobal({ nHoldMs: 500, bInspection: false, bManualEntry: false }).timerMode).toBe("timer");
  });
});

describe("Phase 1 settings migration", () => {
  it("extracts event, hold time and inspection", () => {
    expect(parseLegacySessionValues({ eventId: "222", nHoldMs: 500, bInspection: true, bHideTimeWhileRunning: true })).toEqual({
      event: "222",
      settings: { nHoldMs: 500, bInspection: true, bManualEntry: false },
    });
  });
  it("falls back to defaults for invalid or missing values", () => {
    expect(parseLegacySessionValues({ eventId: "nope", nHoldMs: 5000 })).toEqual({
      settings: { nHoldMs: 500, bInspection: false, bManualEntry: false },
    });
    expect(parseLegacySessionValues(null)).toEqual({ settings: { nHoldMs: 500, bInspection: false, bManualEntry: false } });
  });
});

describe("appearance", () => {
  it("themeOf follows the system unless overridden", () => {
    expect(themeOf({ bOverrideAppearance: false, bDarkMode: false })).toBeNull();
    expect(themeOf({ bOverrideAppearance: true, bDarkMode: true })).toBe("dark");
    expect(themeOf({ bOverrideAppearance: true, bDarkMode: false })).toBe("light");
  });

  it("the pre-paint script applies the override and tolerates broken storage", () => {
    const setProperty = vi.fn();
    const elRoot = { dataset: {} as Record<string, string>, style: { setProperty } };
    let sStored: string | null = null;
    vi.stubGlobal("document", { documentElement: elRoot });
    vi.stubGlobal("localStorage", { getItem: (sKey: string) => (sKey === S_SETTINGS_KEY ? sStored : null) });
    const run = () => new Function(S_THEME_SCRIPT)() as void;
    try {
      sStored = JSON.stringify({ bOverrideAppearance: true, bDarkMode: false });
      run();
      expect(elRoot.dataset.theme).toBe("light");
      sStored = JSON.stringify({ bOverrideAppearance: true });
      run();
      expect(elRoot.dataset.theme).toBe("dark");
      elRoot.dataset = {};
      sStored = "{broken";
      expect(run).not.toThrow();
      sStored = JSON.stringify({ bOverrideAppearance: false, bDarkMode: false });
      run();
      sStored = null;
      run();
      expect(elRoot.dataset.theme).toBeUndefined();
      expect(setProperty).not.toHaveBeenCalled();
      sStored = JSON.stringify({ nFontWeight: 700 });
      run();
      expect(setProperty).toHaveBeenCalledWith("--font-weight-recursive", "700");
      sStored = JSON.stringify({ nFontWeight: 9000 });
      run();
      expect(setProperty).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("settings with object values", () => {
  it("an unrelated update keeps bldScrambleSpec (same reference) and does not mark the synced settings dirty", async () => {
    const { getSettings, updateSettings } = await import("@/lib/settings/settings");
    updateSettings({ bSettingsDirty: false }, { bRemote: true });
    const before = getSettings();
    updateSettings({ nInstallHintDismissals: before.nInstallHintDismissals + 1 });
    const after = getSettings();
    expect(after.bldScrambleSpec).toBe(before.bldScrambleSpec);
    expect(after.bSettingsDirty).toBe(false);
    expect(after.nSettingsUpdatedAt).toBe(before.nSettingsUpdatedAt);
    // A real change of the spec still counts.
    updateSettings({ bldScrambleSpec: { ...before.bldScrambleSpec, parity: "odd" } });
    expect(getSettings().bSettingsDirty).toBe(true);
  });
});

describe("settings in two tabs", () => {
  it("takes over what another tab saved, so a later change does not write the old values back", async () => {
    const mStorage = new Map<string, string>();
    const fakeWindow = Object.assign(new EventTarget(), {
      localStorage: { getItem: (s: string) => mStorage.get(s) ?? null, setItem: (s: string, v: string) => void mStorage.set(s, v) },
    });
    vi.stubGlobal("window", fakeWindow);
    vi.resetModules();
    const { getSettings, subscribeSettings, updateSettings } = await import("@/lib/settings/settings");
    const before = getSettings();
    const listener = vi.fn();
    subscribeSettings(listener);
    const storageEvent = (key: string | null) => fakeWindow.dispatchEvent(Object.assign(new Event("storage"), { key }));

    mStorage.set(S_SETTINGS_KEY, JSON.stringify({ ...before, nHoldMs: 200 }));
    storageEvent("something.else");
    expect(getSettings().nHoldMs).toBe(before.nHoldMs);
    storageEvent(S_SETTINGS_KEY);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(getSettings().nHoldMs).toBe(200);
    expect(getSettings().bldScrambleSpec).toBe(before.bldScrambleSpec);
    updateSettings({ bInspection: true });
    expect(JSON.parse(mStorage.get(S_SETTINGS_KEY) ?? "")).toMatchObject({ nHoldMs: 200, bInspection: true });

    mStorage.clear();
    storageEvent(null);
    expect(getSettings().nHoldMs).toBe(defaultSettings.nHoldMs);
    vi.unstubAllGlobals();
    vi.resetModules();
  });
});
