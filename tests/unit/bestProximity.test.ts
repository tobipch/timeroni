import { describe, expect, it } from "vitest";
import { DNF } from "@/lib/stats/average";
import { bestProximity } from "@/lib/stats/bestProximity";

describe("bestProximity", () => {
  it("has no value without a current or best value, or with a DNF", () => {
    expect(bestProximity(null, 10000, 5)).toBeNull();
    expect(bestProximity(10000, null, 5)).toBeNull();
    expect(bestProximity(DNF, 10000, 5)).toBeNull();
    expect(bestProximity(10000, DNF, 5)).toBeNull();
    expect(bestProximity(10000, 0, 5)).toBeNull();
  });

  it("marks a tie or a better value as the best (full line)", () => {
    expect(bestProximity(10000, 10000, 5)).toEqual({ bBest: true, nDistance: 0, nFill: 1, nOpacity: 1 });
    expect(bestProximity(9000, 10000, 12)?.bBest).toBe(true);
  });

  it("keeps full opacity up to 10 % (AO5) and fills by closeness", () => {
    const p = bestProximity(10900, 10000, 5);
    expect(p?.bBest).toBe(false);
    expect(p?.nDistance).toBeCloseTo(0.09);
    expect(p?.nOpacity).toBe(1);
    expect(p?.nFill).toBeCloseTo(1 - 0.09 / 0.35);
    expect(bestProximity(11100, 10000, 5)?.nOpacity).toBeLessThan(1);
  });

  it("fades beyond 10 % down to 0.25 and keeps a sliver of fill", () => {
    expect(bestProximity(12250, 10000, 5)?.nOpacity).toBeCloseTo(0.625);
    const far = bestProximity(20000, 10000, 5);
    expect(far?.nOpacity).toBe(0.25);
    expect(far?.nFill).toBe(0.03);
  });

  it("scales the distance with the window size", () => {
    // 2.236 % at AO100 counts like 10 % at AO5.
    expect(bestProximity(10223.6, 10000, 100)?.nDistance).toBeCloseTo(0.1, 3);
    expect(bestProximity(10300, 10000, 100)?.nOpacity).toBeLessThan(1);
  });
});
