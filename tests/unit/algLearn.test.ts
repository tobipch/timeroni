import { describe, expect, it } from "vitest";
import { askLater, dueCount, inDays, known, learnDay, learnPlan, learnQueue, learnStateSchema, mergeLearn, N_LEARNED_LEVEL, planned, rate, sameLearn, shown, type LearnEntry, type LearnState } from "@/lib/algs/learn";
import { backupJson } from "@/lib/export/formats";
import { parseImport } from "@/lib/import/parse";
import { parseSettings } from "@/lib/settings/schema";

const T = 20_000;

describe("learn mode rules", () => {
  it("a case climbs from tomorrow to 30 days and counts as learned after four good answers", () => {
    let entry: LearnEntry = shown(undefined, T);
    expect(entry).toEqual([0, T, T, T]);
    let nDay = T;
    const aGaps: number[] = [];
    for (let i = 0; i < 6; i++) {
      entry = rate(entry, "knew", nDay);
      aGaps.push(entry[1] - nDay);
      nDay = entry[1];
      if (i === 2) expect(entry[0]).toBeLessThan(N_LEARNED_LEVEL);
      if (i === 3) expect(entry[0]).toBe(N_LEARNED_LEVEL);
    }
    expect(aGaps).toEqual([1, 3, 7, 14, 30, 30]);
    expect(entry[3]).toBe(T);
  });

  it("slow keeps the level, forgotten starts again today and then comes tomorrow", () => {
    expect(rate([3, T, T - 7, 1], "slow", T)).toEqual([3, T + 7, T, 1]);
    expect(rate([0, T, T, T], "slow", T)).toEqual([1, T + 1, T, T]);
    const forgot = rate([5, T, T - 30, 1], "forgot", T);
    expect(forgot).toEqual([0, T, T, 1]);
    expect(rate(forgot, "knew", T)).toEqual([1, T + 1, T, 1]);
  });

  it("plans the new ones of the day in order and the due ones longest due first", () => {
    const aCases = ["a", "b", "c", "d", "e", "f"];
    const state: LearnState = { "pll:b": [2, T - 1, T - 4, 1], "pll:c": [1, T - 3, T - 4, 1], "pll:d": [4, T + 9, T, 1], "oll:a": [1, T, T, 1] };
    const plan = learnPlan(state, "pll", aCases, 2, T);
    expect(plan).toEqual({ aNew: ["a", "e"], aRepeat: ["c", "b"], nLearned: 1, nFresh: 3, nNextDay: T + 9 });
    // One case was started today already: only one more.
    expect(learnPlan({ ...state, "pll:a": shown(undefined, T) }, "pll", aCases, 2, T).aNew).toEqual(["e"]);
    expect(learnPlan(state, "pll", aCases, 0, T).aNew).toEqual([]);
    // "Learn it today" comes on top and is shown with its algorithm first.
    expect(learnPlan({ "pll:f": planned(T) }, "pll", aCases, 1, T).aNew).toEqual(["f"]);
    // Nothing left today: tomorrow the next new ones.
    expect(learnPlan({ "pll:a": rate(shown(undefined, T), "knew", T) }, "pll", ["a", "b"], 1, T)).toMatchObject({ aNew: [], aRepeat: [], nNextDay: T + 1 });
    expect(dueCount(state, T)).toBe(3);
    expect(dueCount(state, T, "pll")).toBe(2);
  });

  it("a known case does not use up a new one of the day", () => {
    const state = { "pll:a": known(undefined, T) };
    const plan = learnPlan(state, "pll", ["a", "b"], 1, T);
    expect(plan).toMatchObject({ aNew: ["b"], nLearned: 1 });
    expect(state["pll:a"][1]).toBe(T + 14);
  });

  it("mixes new and due cases and asks a new one two cards later", () => {
    const aQueue = learnQueue({ aNew: ["n1", "n2"], aRepeat: ["r1", "r2", "r3"], nLearned: 0, nFresh: 2, nNextDay: null });
    expect(aQueue.map((q) => q.sCase)).toEqual(["n1", "r1", "r2", "n2", "r3"]);
    expect(aQueue.map((q) => q.bNew)).toEqual([true, false, false, true, false]);
    const aNext = askLater(aQueue, 0);
    expect(aNext.map((q) => q.sCase)).toEqual(["n1", "r1", "r2", "n1", "n2", "r3"]);
    expect(aNext[3]?.bNew).toBe(false);
    expect(askLater([{ sCase: "n1", bNew: true }], 0)).toHaveLength(2);
    expect(askLater([], 0)).toEqual([]);
  });

  it("the day follows the local calendar and Day Starts At", () => {
    const at = (h: number) => new Date(2026, 6, 12, h, 30).getTime();
    expect(learnDay(at(23), 0)).toBe(learnDay(at(0), 0));
    expect(learnDay(at(3), 4)).toBe(learnDay(at(12), 4) - 1);
    expect(learnDay(at(12), 0)).toBe(Date.UTC(2026, 6, 12) / 86_400_000);
    expect([inDays(0), inDays(1), inDays(14)]).toEqual(["today", "tomorrow", "in 14 days"]);
  });

  it("merges two devices per case: the newer answer, on one day the higher level", () => {
    const a: LearnState = { "pll:T": [2, T, T - 3, 1], "pll:Y": [1, T, T, 1] };
    const b: LearnState = { "pll:T": [3, T + 7, T, 1], "pll:Y": [2, T + 3, T, 1], "pll:F": [1, T, T, 1] };
    const both = { "pll:T": b["pll:T"], "pll:Y": b["pll:Y"], "pll:F": b["pll:F"] };
    expect(mergeLearn(a, b)).toEqual(both);
    expect(mergeLearn(b, a)).toEqual(both);
    expect(sameLearn(mergeLearn(a, b), b)).toBe(true);
    expect(sameLearn(a, b)).toBe(false);
  });

  it("drops invalid entries one by one; the backup keeps the progress", async () => {
    const raw = { "pll:T": [2, T, T, 1], "pll:Y": [9, T, T, 1], bad: [1, T, T, 1], "pll:F": "x" };
    expect(learnStateSchema.parse(raw)).toEqual({ "pll:T": [2, T, T, 1] });
    expect(learnStateSchema.parse(5)).toEqual({});
    expect(parseSettings({ nLearnPerDay: 99 }).nLearnPerDay).toBe(10);
    const parsed = await parseImport(backupJson([], 0, {}, { "pll:T": [2, T, T, 1] }));
    expect(parsed.format === "backup" && parsed.algLearn).toEqual({ "pll:T": [2, T, T, 1] });
  });
});
