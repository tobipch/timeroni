import { describe, expect, it } from "vitest";
import { formatDuration, totalSolveMs } from "@/lib/stats/format";

describe("total solve time", () => {
  it("adds the clock times (a +2 penalty is not time spent)", () => {
    expect(totalSolveMs([])).toBe(0);
    expect(totalSolveMs([{ timeMs: 10_000 }, { timeMs: 11_500 }, { timeMs: 0 }])).toBe(21_500);
  });

  it("formats in whole units, floored", () => {
    expect(formatDuration(0)).toBe("0 s");
    expect(formatDuration(59_999)).toBe("59 s");
    expect(formatDuration(66_500)).toBe("1 min 6 s");
    expect(formatDuration(416_900)).toBe("6 min 56 s");
    expect(formatDuration(3_600_000)).toBe("1 h 0 min");
    expect(formatDuration(85_440_000)).toBe("23 h 44 min");
    expect(formatDuration(500 * 3_600_000)).toBe("500 h 0 min");
  });
});
