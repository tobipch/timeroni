import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { firstUseAt, getSeenUpdate, isNewUpdate, isUpdateOut, latestUpdate, markUpdatesSeen, resetSeenUpdateCache, S_LATEST_UPDATE, S_PLANNED_UPDATE, subscribeSeenUpdate } from "@/lib/updates/seen";
import { A_UPDATES } from "@/lib/updates/updates";

const S_KEY = "timeroni.updates.v1";
const M_ = new Map<string, string>();

beforeEach(() => {
  M_.clear();
  resetSeenUpdateCache();
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${S_LATEST_UPDATE}T12:00:00`) });
  vi.stubGlobal("localStorage", { getItem: (s: string) => M_.get(s) ?? null, setItem: (s: string, v: string) => void M_.set(s, v) });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("updates list", () => {
  it("is sorted newest first, with real dates, and the newest one is S_LATEST_UPDATE", () => {
    const aDates = A_UPDATES.map((d) => d.sDate);
    expect(aDates).toEqual([...new Set(aDates)].sort().reverse());
    for (const sDate of aDates) expect(new Date(`${sDate}T00:00:00Z`).toISOString().slice(0, 10)).toBe(sDate);
    // Days planned for later (S_PLANNED_UPDATE) come on top.
    expect(aDates.find((s) => s <= S_LATEST_UPDATE)).toBe(S_LATEST_UPDATE);
    expect(aDates.filter((s) => s > S_LATEST_UPDATE)).toEqual(S_PLANNED_UPDATE > S_LATEST_UPDATE ? [S_PLANNED_UPDATE] : []);
  });

  it("explains every feature briefly", () => {
    for (const day of A_UPDATES) {
      expect(day.aItems.length).toBeGreaterThan(0);
      expect(new Set(day.aItems.map((i) => i.sName)).size).toBe(day.aItems.length);
      for (const item of day.aItems) {
        expect(item.sName.length).toBeLessThanOrEqual(34);
        expect(item.sText.length).toBeLessThanOrEqual(130);
      }
    }
  });
});

describe("new updates", () => {
  const nBefore = new Date(`${S_LATEST_UPDATE}T00:00:00`).getTime();

  it("before the first visit only the newest day is new, and only for people who were here before it", () => {
    expect(isNewUpdate(S_LATEST_UPDATE, "", nBefore - 1)).toBe(true);
    expect(isNewUpdate("2026-12-02", "", 0)).toBe(false);
    expect(isNewUpdate(S_LATEST_UPDATE, "", nBefore + 1)).toBe(false);
    expect(isNewUpdate(S_LATEST_UPDATE, "", Infinity)).toBe(false);
  });

  it("a planned day comes out on its date", () => {
    const nLater = new Date("2999-12-31T00:00:00").getTime();
    expect(isUpdateOut("2999-12-31", nLater - 1)).toBe(false);
    expect(isUpdateOut("2999-12-31", nLater)).toBe(true);
    const nDay = new Date(`${S_PLANNED_UPDATE}T00:00:00`).getTime();
    expect(latestUpdate(nDay - 1)).toBe(S_LATEST_UPDATE);
    expect(latestUpdate(nDay)).toBe(S_PLANNED_UPDATE > S_LATEST_UPDATE ? S_PLANNED_UPDATE : S_LATEST_UPDATE);
    // A wrong clock of the device hides nothing that is out.
    expect(isUpdateOut("2026-12-28", 0)).toBe(true);
    markUpdatesSeen();
    expect(getSeenUpdate()).toBe(S_LATEST_UPDATE);
    vi.setSystemTime(nDay);
    markUpdatesSeen();
    expect(getSeenUpdate()).toBe(latestUpdate(nDay));
  });

  it("after a visit every later day is new", () => {
    expect(isNewUpdate("2026-12-21", "2026-12-20", Infinity)).toBe(true);
    expect(isNewUpdate("2026-12-20", "2026-12-20", 0)).toBe(false);
  });

  it("first use is the oldest session, deleted ones included", () => {
    expect(firstUseAt({ sessions: [{ createdAt: 5 }, { createdAt: 9 }], deletedSessions: [{ createdAt: 3 }] })).toBe(3);
    expect(firstUseAt({ sessions: [], deletedSessions: [] })).toBe(Infinity);
  });

  it("remembers the visit and tells the listeners once", () => {
    const listener = vi.fn();
    const off = subscribeSeenUpdate(listener);
    expect(getSeenUpdate()).toBe("");
    markUpdatesSeen();
    markUpdatesSeen();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(M_.get(S_KEY)).toBe(S_LATEST_UPDATE);
    off();
    resetSeenUpdateCache();
    expect(getSeenUpdate()).toBe(S_LATEST_UPDATE);
  });

  it("survives broken values and blocked storage", () => {
    M_.set(S_KEY, "zzz");
    expect(getSeenUpdate()).toBe("");
    resetSeenUpdateCache();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const fail = () => {
      throw new Error("blocked");
    };
    vi.stubGlobal("localStorage", { getItem: fail, setItem: fail });
    expect(getSeenUpdate()).toBe("");
    markUpdatesSeen();
    expect(getSeenUpdate()).toBe(S_LATEST_UPDATE);
    expect(warn).toHaveBeenCalledTimes(2);
  });
});
