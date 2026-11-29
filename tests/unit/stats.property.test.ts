import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { averageOfValues, DNF, roundAverageMs } from "@/lib/stats/average";
import { targetForNext } from "@/lib/stats/prediction";
import { rollingAverage, rollingMean } from "@/lib/stats/rolling";

/** Effective times: 0.01 s .. 20 min in 10 ms steps, with occasional DNFs. */
const arbValue = fc.oneof(
  { weight: 9, arbitrary: fc.integer({ min: 1, max: 120_000 }).map((n) => n * 10) },
  { weight: 1, arbitrary: fc.constant(DNF) },
);

function naiveRolling(aValues: readonly number[], nSize: number, bMean: boolean): (number | null)[] {
  return aValues.map((_, i) => {
    if (i < nSize - 1) return null;
    const aWindow = aValues.slice(i - nSize + 1, i + 1);
    if (!bMean) return averageOfValues(aWindow);
    return aWindow.includes(DNF) ? DNF : roundAverageMs(aWindow.reduce((a, b) => a + b, 0) / nSize);
  });
}

describe("statistics properties", () => {
  it("aoN lies between the best and worst value of its window", () => {
    fc.assert(
      fc.property(fc.array(arbValue, { minLength: 3, maxLength: 120 }), (aValues) => {
        const nAvg = averageOfValues(aValues);
        if (nAvg === null || nAvg === DNF) return;
        const nMin = Math.min(...aValues);
        const nMax = Math.max(...aValues.filter((n) => n !== DNF));
        // Rounding to 1/100 s (or 1 s) can move the result by at most half a step.
        const nSlack = nMax >= 600_000 ? 500 : 5;
        expect(nAvg).toBeGreaterThanOrEqual(nMin - nSlack);
        expect(nAvg).toBeLessThanOrEqual(nMax + nSlack);
      }),
    );
  });

  it("the order of solves within a window does not change the average", () => {
    fc.assert(
      fc.property(fc.array(arbValue, { minLength: 3, maxLength: 120 }).chain((a) => fc.tuple(fc.constant(a), fc.shuffledSubarray(a, { minLength: a.length, maxLength: a.length }))), ([aValues, aShuffled]) => {
        expect(averageOfValues(aShuffled)).toBe(averageOfValues(aValues));
      }),
    );
  });

  it("incremental rolling averages equal the naive computation for every window", () => {
    fc.assert(
      fc.property(
        fc.array(arbValue, { minLength: 0, maxLength: 160 }),
        fc.constantFrom(5, 12, 13, 50, 100),
        (aValues, nSize) => {
          expect(rollingAverage(aValues, nSize)).toEqual(naiveRolling(aValues, nSize, false));
        },
      ),
      { numRuns: 300 },
    );
  });

  it("incremental rolling means equal the naive computation", () => {
    fc.assert(
      fc.property(fc.array(arbValue, { maxLength: 80 }), fc.integer({ min: 1, max: 10 }), (aValues, nSize) => {
        expect(rollingMean(aValues, nSize)).toEqual(naiveRolling(aValues, nSize, true));
      }),
    );
  });

  it("the target time reaches the target and 10 ms slower does not", () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 500, max: 3000 }).map((n) => n * 10), { minLength: 4, maxLength: 4 }),
        fc.integer({ min: 500, max: 3000 }).map((n) => n * 10),
        (aTimes, nTarget) => {
          const aFour = aTimes.map((timeMs) => ({ timeMs, penalty: "none" as const }));
          const result = targetForNext(aFour, nTarget);
          if (result?.kind !== "needed") return;
          const ao5 = (nMs: number) => averageOfValues([...aTimes, nMs]) ?? DNF;
          expect(ao5(result.nMaxMs)).toBeLessThanOrEqual(nTarget);
          expect(ao5(result.nMaxMs + 10)).toBeGreaterThan(nTarget);
        },
      ),
    );
  });
});
