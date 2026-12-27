import { describe, expect, it } from "vitest";
import { pushRecentSession, quickSwitchSessions } from "@/lib/data/recentSessions";
import type { Session } from "@/lib/db/schema";

function session(id: string, bPinned = false, deleted = false): Session {
  return { id, name: id, event: "333", type: "standard", settings: { nHoldMs: 500, bInspection: false, bManualEntry: false }, sortOrder: 0, createdAt: 0, updatedAt: 0, deleted, bPinned };
}

describe("pushRecentSession", () => {
  it("moves the session to the front without duplicates and keeps at most 20", () => {
    expect(pushRecentSession(["a", "b", "c"], "b")).toEqual(["b", "a", "c"]);
    expect(pushRecentSession([], "x")).toEqual(["x"]);
    const aLong = Array.from({ length: 20 }, (_, i) => `s${i}`);
    expect(pushRecentSession(aLong, "new")).toHaveLength(20);
    expect(pushRecentSession(aLong, "new")[0]).toBe("new");
  });
});

describe("quickSwitchSessions", () => {
  it("lists up to nPerRow pinned and as many other sessions, by this device's history, then newest solve, then name", () => {
    const aSessions = [
      session("p1", true),
      session("p2", true),
      session("p3", true),
      session("p4", true),
      session("a"),
      session("b"),
      session("c"),
      session("d"),
      session("gone", false, true),
    ];
    const { aPinned, aRecent } = quickSwitchSessions(aSessions, ["p4", "c", "gone"], { a: 5, b: 9, p2: 1 }, 3);
    expect(aPinned.map((s) => s.id)).toEqual(["p4", "p2", "p1"]);
    expect(aRecent.map((s) => s.id)).toEqual(["c", "b", "a"]);
  });

  it("returns empty lists for no sessions", () => {
    expect(quickSwitchSessions([], [], {}, 5)).toEqual({ aPinned: [], aRecent: [] });
  });
});
