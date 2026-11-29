import { describe, expect, it } from "vitest";
import { defaultSettings, parseSettings } from "@/lib/settings/settings";

describe("settings parsing", () => {
  it("defaults", () => {
    expect(defaultSettings).toEqual({
      eventId: "333",
      nHoldMs: 300,
      bInspection: false,
      bInspectionCountdown: false,
      inspectionAlert: "voice",
      bHideTimeWhileRunning: false,
      bShowScrambleImage: true,
      nScrambleFontSize: 18,
    });
    expect(parseSettings(null)).toEqual(defaultSettings);
    expect(parseSettings("x")).toEqual(defaultSettings);
  });
  it("keeps valid fields and replaces invalid ones", () => {
    const s = parseSettings({ nHoldMs: 5000, bInspection: true, eventId: "nope", nScrambleFontSize: 20, extra: 1 });
    expect(s.nHoldMs).toBe(300);
    expect(s.bInspection).toBe(true);
    expect(s.eventId).toBe("333");
    expect(s.nScrambleFontSize).toBe(20);
    expect(s).not.toHaveProperty("extra");
  });
  it("accepts boundary hold times", () => {
    expect(parseSettings({ nHoldMs: 0 }).nHoldMs).toBe(0);
    expect(parseSettings({ nHoldMs: 1000 }).nHoldMs).toBe(1000);
    expect(parseSettings({ nHoldMs: 12.5 }).nHoldMs).toBe(300);
  });
});
