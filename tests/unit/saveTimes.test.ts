import { afterEach, describe, expect, it, vi } from "vitest";
import { loadSaveChoice, sessionsFor, storeSaveChoice, targetSession } from "@/lib/data/saveTimes";
import type { Session } from "@/lib/db/schema";

const session = (id: string, event: string, type: Session["type"] = "standard", bDeleted = false) =>
  ({ id, name: id, event, type, deleted: bDeleted, settings: { nHoldMs: 500, bInspection: false, bManualEntry: false }, sortOrder: 1, createdAt: 1, updatedAt: 1 }) as Session;

describe("times of a tool into a session", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const aSessions = [session("a", "333"), session("b", "333"), session("c", "222"), session("d", "333", "compsim"), session("e", "333", "standard", true), session("f", "333", "multiphase")];

  it("offers standard sessions of the event only", () => {
    expect(sessionsFor(aSessions, "333").map((s) => s.id)).toEqual(["a", "b"]);
    expect(sessionsFor(aSessions, "pyram")).toEqual([]);
  });

  it("uses the chosen session, else the active one, else the first that fits; none: a new one", () => {
    expect(targetSession(aSessions, aSessions[0] ?? null, "333", "b")?.id).toBe("b");
    expect(targetSession(aSessions, aSessions[1] ?? null, "333", "gone")?.id).toBe("b");
    expect(targetSession(aSessions, aSessions[2] ?? null, "333", undefined)?.id).toBe("a");
    expect(targetSession(aSessions, aSessions[0] ?? null, "333", "d")?.id).toBe("a");
    expect(targetSession(aSessions, aSessions[0] ?? null, "333", "new")).toBeNull();
    expect(targetSession(aSessions, null, "pyram", undefined)).toBeNull();
  });

  it("remembers the choice on the device; off when nothing (or nothing readable) is stored", () => {
    const mStore = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (s: string) => mStore.get(s) ?? null, setItem: (s: string, v: string) => mStore.set(s, v) });
    expect(loadSaveChoice("battle")).toEqual({ bOn: false, mSessions: {} });
    storeSaveChoice("battle", { bOn: true, mSessions: { "333": "a" } });
    expect(loadSaveChoice("battle")).toEqual({ bOn: true, mSessions: { "333": "a" } });
    // Every tool has its own choice.
    expect(loadSaveChoice("weekly")).toEqual({ bOn: false, mSessions: {} });
    // Solves in a Battle royale or a race are normal practice: on by default.
    expect(loadSaveChoice("race").bOn).toBe(true);
    expect(loadSaveChoice("playground")).toEqual({ bOn: true, mSessions: {} });
    mStore.set("timeroni.battle.save.v1", "{broken");
    expect(loadSaveChoice("battle")).toEqual({ bOn: false, mSessions: {} });
  });
});
