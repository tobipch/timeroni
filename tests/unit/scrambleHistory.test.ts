import { describe, expect, it } from "vitest";
import { historyLabel, N_SCRAMBLE_HISTORY, scrambleHistory } from "@/lib/scramble/history";

describe("scrambleHistory", () => {
  it("keeps the newest solves with a scramble, at most 12", () => {
    const aSolves = Array.from({ length: 20 }, (_, i) => ({ id: i, scramble: i === 1 ? " " : `R U ${i}` }));
    const aHistory = scrambleHistory(aSolves);
    expect(aHistory).toHaveLength(N_SCRAMBLE_HISTORY);
    expect(aHistory[0]?.id).toBe(0);
    expect(aHistory[1]?.id).toBe(2);
    expect(aHistory.at(-1)?.id).toBe(12);
  });

  it("is empty without scrambles (Timer Only)", () => {
    expect(scrambleHistory([{ scramble: "" }])).toEqual([]);
  });
});

describe("historyLabel", () => {
  it("names the steps", () => {
    expect(historyLabel(1)).toBe("Last");
    expect(historyLabel(2)).toBe("2 ago");
    expect(historyLabel(12)).toBe("12 ago");
  });
});
