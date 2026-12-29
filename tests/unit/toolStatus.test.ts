import { describe, expect, it, vi } from "vitest";
import { parseTrainer } from "@/lib/algs/trainer";
import type { VersusRound, VersusSession } from "@/lib/versus/model";
import { algTrainerStatus, goalsStatus, storedRoom, versusStatus } from "@/lib/tools/status";

const round = (nA: number, nB: number | null): VersusRound => ({
  id: crypto.randomUUID(),
  scramble: "R U",
  results: [{ timeMs: nA, penalty: "none" }, nB === null ? null : { timeMs: nB, penalty: "none" }],
  createdAt: 0,
});
const game = (sId: string, nUpdated: number, rounds: VersusRound[], nTarget: number | null = null): VersusSession => ({
  id: sId,
  name: "",
  players: ["Tobi", "Lena"],
  event: "333",
  nTarget,
  rounds,
  createdAt: 0,
  updatedAt: nUpdated,
});

describe("tools list live state", () => {
  it("Alg Trainer: mean of the recent means of the set in use only", () => {
    expect(algTrainerStatus(parseTrainer({}))).toBeNull();
    const pll = parseTrainer({ mTimes: { Aa: [1000, 3000], Ub: [4000], "oll:1": [9000] } });
    expect(algTrainerStatus(pll)).toEqual({ sSet: "PLL", nMeanMs: 3000 });
    expect(algTrainerStatus({ ...pll, sSet: "oll" })).toEqual({ sSet: "OLL", nMeanMs: 9000 });
    expect(algTrainerStatus({ ...pll, sSet: "zbll" })).toBeNull();
    // One Handed keeps its own times under "ohpll:".
    expect(algTrainerStatus({ ...pll, sSet: "ohpll", mTimes: { ...pll.mTimes, "ohpll:Aa": [8000] } })).toEqual({ sSet: "OH PLL", nMeanMs: 8000 });
    expect(algTrainerStatus({ ...pll, sSet: "new", mTimes: { "new:x": [500] } })).toEqual({ sSet: "NEW", nMeanMs: 500 });
  });

  it("Versus: the newest unfinished game with rounds, with its score", () => {
    expect(versusStatus([])).toBeNull();
    expect(versusStatus([game("empty", 9, [])])).toBeNull();
    const won = game("won", 8, [round(1, 2)], 1);
    expect(versusStatus([won])).toBeNull();
    const aGames = [won, game("old", 1, [round(1, 2)]), game("new", 5, [round(1, 2), round(3, 2), round(1, null)])];
    expect(versusStatus(aGames)).toEqual({ sId: "new", sText: "Tobi 1 : 1 Lena" });
    const three = { ...game("three", 9, []), players: ["Tobi", "Lena", "Max"], rounds: [{ ...round(1, 2), results: [3, 2, 4].map((timeMs) => ({ timeMs, penalty: "none" as const })) }] };
    expect(versusStatus([three])?.sText).toBe("Tobi 0, Lena 1, Max 0");
  });

  it("Goals: done of all today, nothing without goals", () => {
    expect(goalsStatus(0, new Map())).toBeNull();
    const done = { bDone: true, nFraction: 1, nValue: 3 };
    const open = { bDone: false, nFraction: 0.5, nValue: 1 };
    expect(goalsStatus(3, new Map([["a", done], ["b", done], ["c", open]]))).toBe("2 of 3 done today");
  });

  it("rooms: only a valid stored room code", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(storedRoom(null)).toBeNull();
    expect(storedRoom("{")).toBeNull();
    expect(warn).toHaveBeenCalledOnce();
    expect(storedRoom("null")).toBeNull();
    expect(storedRoom(JSON.stringify({ pid: "x" }))).toBeNull();
    expect(storedRoom(JSON.stringify({ room: "abc" }))).toBeNull();
    expect(storedRoom(JSON.stringify({ room: "KXPQ" }))).toBe("KXPQ");
    warn.mockRestore();
  });
});
