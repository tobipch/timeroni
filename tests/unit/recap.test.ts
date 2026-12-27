import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Session, Solve } from "@/lib/db/schema";
import { isInviteDue, isRecapOut, markInviteSeen } from "@/lib/recap/invite";
import { buildRecap } from "@/lib/recap/recap";
import type { RegionRecords } from "@/lib/records/records";
import type { EventId } from "@/lib/scramble/events";

const at = (nMonth: number, nDay: number, nHour = 12, nMinute = 0) => new Date(nMonth === 1 ? 2027 : 2026, nMonth - 1, nDay, nHour, nMinute).getTime();
let nId = 0;
const solve = (event: EventId, timeMs: number, createdAt: number, more: Partial<Solve> = {}): Solve => ({ id: `s${nId++}`, sessionId: "a", timeMs, penalty: "none", scramble: "R U", event, createdAt, updatedAt: createdAt, deleted: false, ...more });
const session = (id: string, createdAt: number, type: Session["type"] = "standard") => ({ id, name: id, type, createdAt });
const aSessions = [session("a", at(12, 1)), session("t", at(12, 1), "timeronly")];
const records = { events: { "333": { nr: {}, cr: {}, wr: { average: 500 } }, "222": { nr: {}, cr: {}, wr: { average: 100 } } }, personal: null } as unknown as RegionRecords;
const row = (n: number, make: (i: number) => Solve) => Array.from({ length: n }, (_, i) => make(i));

describe("early days recap", () => {
  it("needs ten solves in the early days", () => {
    expect(buildRecap([], aSessions, 0, at(12, 31), null)).toBeNull();
    expect(buildRecap(row(9, (i) => solve("333", 9000, at(12, 2, 10, i))), aSessions, 0, at(12, 31), null)).toBeNull();
    // The timer without a puzzle, solves of 2027 and those of deleted sessions are no part of it.
    const aOut = [...row(9, (i) => solve("333", 9000, at(12, 2, 10, i))), solve("333", 9000, at(12, 3), { sessionId: "t" }), solve("333", 9000, at(1, 1)), solve("333", 9000, at(12, 3), { sessionId: "gone" })];
    expect(buildRecap(aOut, aSessions, 0, at(1, 5), null)).toBeNull();
  });

  it("covers 31 December and stops there", () => {
    const aSolves = [...row(10, (i) => solve("333", 9000, at(12, 29, 10, i))), solve("minx", 80_000, at(12, 31, 23, 50)), solve("333", 9000, at(1, 1, 0, 5))];
    const recap = buildRecap(aSolves, aSessions, 0, at(1, 9), null);
    expect(recap).toMatchObject({ nCount: 11, nMs: 170_000, sFrom: "2026-12-29", aDays: ["333", null, "minx"], nActiveDays: 2 });
    expect(recap?.aEvents.map((e) => e.event)).toEqual(["333", "minx"]);
    // On the day itself the calendar ends today.
    expect(buildRecap(aSolves, aSessions, 0, at(12, 30), null)?.aDays).toHaveLength(2);
  });

  it("leaves an imported history from before the launch out", () => {
    const aImported = row(50, (i) => solve("333", 20_000, at(5, 1, 10, i)));
    const aBefore = row(20, (i) => solve("333", 20_000, at(12, 1, 8, i)));
    const aHere = row(12, (i) => solve("333", 15_000, at(12, 10, 10, i)));
    const aImport = [session("a", at(12, 9))];
    expect(buildRecap([...aImported, ...aBefore, ...aHere], aImport, 0, at(12, 31), null)).toMatchObject({ nCount: 12, sFrom: "2026-12-10" });
    // Without older solves the session's age says nothing (synced from another device).
    expect(buildRecap([...aBefore, ...aHere], aImport, 0, at(12, 31), null)?.nCount).toBe(32);
  });

  it("finds improvement, closeness to the world record, the hour and blind results", () => {
    const aSolves = [
      ...row(120, (i) => solve("333", 15_000 - i * 25, at(12, 5, 20, 0) + i * 20_000)),
      ...row(10, (i) => solve("222", 9000, at(12, 6, 9, i))),
      ...row(4, (i) => solve("333bf", 90_000 + i, at(12, 7, 9, i), i === 3 ? { penalty: "dnf" } : {})),
      solve("333mbf", 900_000, at(12, 8), { multi: { solved: 4, attempted: 5 } }),
      solve("333fm", 31_000, at(12, 9)),
    ];
    const recap = buildRecap(aSolves, aSessions, 0, at(12, 31), records);
    expect(recap?.aGains).toEqual([{ event: "333", nFromMs: 14_637.5, nToMs: 12_387.5, nPercent: 15 }]);
    expect(recap?.aClose.map((c) => c.event)).toEqual(["333"]);
    expect(recap?.hours).toMatchObject({ nPeak: 20, event: "333" });
    expect(recap?.blind).toMatchObject({ event: "333bf", nCount: 4, nSuccesses: 3, nRow: 3 });
    expect(recap?.multi).toMatchObject({ solved: 4, attempted: 5 });
    // FMC has moves, no time, but its day is not empty.
    expect(recap?.aEvents.find((e) => e.event === "333fm")?.nMs).toBe(0);
    expect(recap?.aDays[4]).toBe("333fm");
    expect(recap?.flames?.nLength).toBeGreaterThan(9);
  });

  it("leaves cards without a story out", () => {
    const recap = buildRecap(row(12, (i) => solve("333", 60_000, at(12, 5, 10, i))), aSessions, 0, at(12, 31), records);
    expect(recap).toMatchObject({ aGains: [], aClose: [], blind: null, multi: null, hours: null, flames: null });
  });
});

describe("invitation", () => {
  const m = new Map<string, string>();
  beforeEach(() => {
    m.clear();
    vi.stubGlobal("localStorage", { getItem: (s: string) => m.get(s) ?? null, setItem: (s: string, v: string) => void m.set(s, v) });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("comes from 31 December to 14 January, once", () => {
    expect(isRecapOut(at(12, 30, 23, 59))).toBe(false);
    expect(isInviteDue(at(12, 30, 23, 59))).toBe(false);
    expect(isInviteDue(at(12, 31, 0, 0))).toBe(true);
    expect(isInviteDue(at(1, 14))).toBe(true);
    expect(isInviteDue(at(1, 15))).toBe(false);
    expect(isRecapOut(at(1, 15))).toBe(true);
    markInviteSeen();
    expect(isInviteDue(at(12, 31))).toBe(false);
  });

  it("stays away without storage", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const fail = () => {
      throw new Error("blocked");
    };
    vi.stubGlobal("localStorage", { getItem: fail, setItem: fail });
    markInviteSeen();
    expect(isInviteDue(at(12, 31))).toBe(false);
    expect(warn).toHaveBeenCalledTimes(2);
  });
});
