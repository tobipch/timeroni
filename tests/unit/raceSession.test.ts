import { describe, expect, it, vi } from "vitest";
import type { Session } from "@/lib/db/schema";
import { fitsRace, S_TEMPORARY, suggestedSession } from "@/lib/play/raceSession";
import { getTimerRace, giveResult, isRaceTurn, setTimerRace, subscribeTimerRace, type TimerRace } from "@/lib/play/timerRace";

const session = (id: string, patch: Partial<Session> = {}): Session => ({ id, name: id, event: "333", type: "standard", createdAt: 1, updatedAt: 1, deleted: false, ...patch }) as Session;

describe("the session of a race", () => {
  const aAll = [session("main"), session("pll", { scrambleType: "pll" }), session("comp", { type: "compsim" }), session("oh", { event: "333oh" }), session("slow")];

  it("fits only as a normal one of the event with WCA scrambles", () => {
    expect(aAll.filter((s) => fitsRace(s, "333")).map((s) => s.id)).toEqual(["main", "slow"]);
  });
  it("is the open one, else the one used last, else a temporary one", () => {
    expect(suggestedSession(aAll, "slow", ["main"], "333")).toBe("slow");
    expect(suggestedSession(aAll, "pll", ["oh", "slow", "main"], "333")).toBe("slow");
    expect(suggestedSession(aAll, null, [], "333")).toBe("main");
    expect(suggestedSession(aAll, "main", ["main"], "444")).toBe(S_TEMPORARY);
  });
});

describe("the race on the timer", () => {
  it("takes one time per round", () => {
    const onResult = vi.fn();
    const listener = vi.fn();
    const off = subscribeTimerRace(listener);
    const race: TimerRace = { bOn: true, bTurn: true, sScramble: "R U", wait: null, note: null, bPenalty: false, onOpen: vi.fn(), onResult, onSaved: vi.fn() };
    expect(isRaceTurn()).toBe(false);
    setTimerRace(race);
    expect(isRaceTurn()).toBe(true);
    giveResult(12_340, "none");
    giveResult(9_990, "none");
    expect(onResult.mock.calls).toEqual([[12_340, "none"]]);
    expect(getTimerRace()?.bTurn).toBe(false);
    expect(listener).toHaveBeenCalledTimes(2);
    off();
    setTimerRace(null);
    giveResult(1, "none");
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
