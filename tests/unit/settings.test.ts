import { describe, expect, it, vi } from "vitest";
import { defaultSettings, parseLegacySessionValues, parseSettings, S_SETTINGS_KEY, themeOf } from "@/lib/settings/settings";
import { S_THEME_SCRIPT } from "@/lib/settings/themeScript";

describe("settings parsing", () => {
  it("defaults", () => {
    expect(defaultSettings).toEqual({
      activeSessionId: null,
      bInstallHintDismissed: false,
      bInspectionCountdown: false,
      inspectionAlert: "voice",
      bShowCancelInspection: true,
      bHideTimeWhileRunning: false,
      bShowScrambleImage: true,
      bShowStatsOnTimer: true,
      nScrambleFontSize: 18,
      nTimesDp: 3,
      bShowZenMode: false,
      bShowConfetti: true,
      bOverrideAppearance: false,
      bDarkMode: true,
    });
    expect(parseSettings(null)).toEqual(defaultSettings);
    expect(parseSettings("x")).toEqual(defaultSettings);
  });
  it("keeps valid fields and replaces invalid ones", () => {
    const s = parseSettings({ nScrambleFontSize: 99, bHideTimeWhileRunning: true, inspectionAlert: "loud", extra: 1 });
    expect(s.nScrambleFontSize).toBe(18);
    expect(s.bHideTimeWhileRunning).toBe(true);
    expect(s.inspectionAlert).toBe("voice");
    expect(s).not.toHaveProperty("extra");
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
    const elRoot = { dataset: {} as Record<string, string> };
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
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
