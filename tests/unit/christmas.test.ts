import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isChristmasDue, markChristmasShown } from "@/lib/christmas/christmas";

const at = (nYear: number, nMonth: number, nDay: number, nHour = 12) => new Date(nYear, nMonth - 1, nDay, nHour);

describe("Christmas popup", () => {
  const M_ = new Map<string, string>();
  beforeEach(() => {
    M_.clear();
    vi.stubGlobal("localStorage", { getItem: (s: string) => M_.get(s) ?? null, setItem: (s: string, sValue: string) => M_.set(s, sValue) });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("is due on 25 December only, local time", () => {
    expect(isChristmasDue(at(2026, 12, 25, 0))).toBe(true);
    expect(isChristmasDue(at(2026, 12, 25, 23))).toBe(true);
    expect(isChristmasDue(at(2026, 12, 24, 23))).toBe(false);
    expect(isChristmasDue(at(2026, 12, 26, 0))).toBe(false);
    expect(isChristmasDue(at(2026, 11, 25))).toBe(false);
  });

  it("comes once per year", () => {
    markChristmasShown(at(2026, 12, 25));
    expect(isChristmasDue(at(2026, 12, 25))).toBe(false);
    expect(isChristmasDue(at(2027, 12, 25))).toBe(true);
  });

  it("stays away when storage is blocked", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const fail = () => {
      throw new Error("blocked");
    };
    vi.stubGlobal("localStorage", { getItem: fail, setItem: fail });
    expect(isChristmasDue(at(2026, 12, 25))).toBe(false);
    markChristmasShown(at(2026, 12, 25));
    expect(warn).toHaveBeenCalledTimes(2);
  });
});
