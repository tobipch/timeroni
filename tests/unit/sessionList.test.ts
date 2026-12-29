import { describe, expect, it } from "vitest";
import {
  groupSessions,
  mergeGroups,
  sessionTypeText,
  shortCount,
} from "@/components/session/sessionList";
import type { Session, SessionType } from "@/lib/db/schema";
import type { EventId } from "@/lib/scramble/events";

function session(
  name: string,
  event: EventId,
  type: SessionType = "standard",
  scrambleType?: string,
): Session {
  return {
    id: name,
    name,
    event,
    type,
    settings: { nHoldMs: 500, bInspection: false, bManualEntry: false },
    sortOrder: 0,
    createdAt: 0,
    updatedAt: 0,
    deleted: false,
    ...(scrambleType ? { scrambleType } : {}),
  };
}

describe("shortCount", () => {
  it("is exact below 1000, then truncated thousands", () => {
    expect(shortCount(0)).toBe("0");
    expect(shortCount(999)).toBe("999");
    expect(shortCount(1000)).toBe("1k");
    expect(shortCount(4812)).toBe("4.8k");
    expect(shortCount(19_999)).toBe("19.9k");
  });
});

describe("sessionTypeText", () => {
  it("shows the scramble type (WCA by default) and the session type where it matters", () => {
    expect(sessionTypeText(session("a", "333"))).toEqual({
      sScramble: "WCA",
      sType: null,
    });
    expect(sessionTypeText(session("a", "333", "standard", "pll"))).toEqual({
      sScramble: "PLL",
      sType: null,
    });
    expect(sessionTypeText(session("a", "555", "standard", "yaul8e"))).toEqual({
      sScramble: "Yau L8E",
      sType: null,
    });
    expect(sessionTypeText(session("a", "333bf", "multiphase"))).toEqual({
      sScramble: "WCA",
      sType: "Multiphase",
    });
    expect(sessionTypeText(session("a", "333", "compsim", "pll"))).toEqual({
      sScramble: "WCA",
      sType: "Compsim",
    });
    expect(sessionTypeText(session("a", "333", "playground"))).toEqual({
      sScramble: null,
      sType: "Playground",
    });
    expect(sessionTypeText(session("a", "333", "timeronly"))).toEqual({
      sScramble: null,
      sType: "Timer Only",
    });
    // A scramble type of another puzzle (stale after an event change) counts as WCA.
    expect(sessionTypeText(session("a", "222", "standard", "pll"))).toEqual({
      sScramble: "WCA",
      sType: null,
    });
  });
});

describe("groupSessions", () => {
  it("groups by event in event-list order, by name inside, playground and timer only last", () => {
    const aGroups = groupSessions([
      session("Stopwatch", "333", "timeronly"),
      session("UB", "333bf"),
      session("Warm-up", "333", "playground"),
      session("PLL drill", "333", "standard", "pll"),
      session("FTO", "fto"),
      session("3x3", "333"),
      session("3BLD Memo", "333bf", "multiphase"),
    ]);
    expect(aGroups.map((g) => g.map((s) => s.name))).toEqual([
      ["3x3", "PLL drill"],
      ["3BLD Memo", "UB"],
      ["FTO"],
      ["Warm-up"],
      ["Stopwatch"],
    ]);
  });
});

describe("mergeGroups", () => {
  it("offers sessions of the same event, scramble type and session type", () => {
    const phases = (name: string, nPhases: number): Session => ({ ...session(name, "333", "multiphase"), nPhases });
    const aGroups = mergeGroups([
      session("play 1", "333", "playground"),
      session("b", "333"),
      session("a", "333"),
      session("unknown type", "333", "standard", "gone"),
      session("pll", "333", "standard", "pll"),
      session("2x2", "222"),
      session("comp", "333", "compsim"),
      phases("4a", 4),
      phases("4b", 4),
      phases("2", 2),
      session("play 2", "222", "playground"),
    ]);
    expect(aGroups.map((g) => g.map((s) => s.name))).toEqual([["4a", "4b"], ["a", "b", "unknown type"], ["play 1", "play 2"]]);
  });
});
