import { describe, expect, it } from "vitest";
import { defaultSettings, parseLegacySessionValues, parseSettings } from "@/lib/settings/settings";

describe("settings parsing", () => {
  it("defaults", () => {
    expect(defaultSettings).toEqual({
      activeSessionId: null,
      bInstallHintDismissed: false,
      bInspectionCountdown: false,
      inspectionAlert: "voice",
      bHideTimeWhileRunning: false,
      bShowScrambleImage: true,
      bShowStatsOnTimer: true,
      nScrambleFontSize: 18,
      nTimesDp: 3,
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
      settings: { nHoldMs: 300, bInspection: false, bManualEntry: false },
    });
    expect(parseLegacySessionValues(null)).toEqual({ settings: { nHoldMs: 300, bInspection: false, bManualEntry: false } });
  });
});
