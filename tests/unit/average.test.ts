import { describe, expect, it } from "vitest";
import { ao5, bo3, DNF, effectiveMs, mo3 } from "@/lib/stats/average";
import type { Penalty } from "@/lib/timer/time";
import { formatStat } from "@/lib/stats/format";

const r = (timeMs: number, penalty: Penalty = "none") => ({ timeMs, penalty });

describe("averages", () => {
  it("effectiveMs", () => {
    expect(effectiveMs(r(10000))).toBe(10000);
    expect(effectiveMs(r(10000, "plus2"))).toBe(12000);
    expect(effectiveMs(r(10000, "dnf"))).toBe(DNF);
  });
  it("ao5", () => {
    expect(ao5([r(10000), r(11000), r(12000), r(13000), r(14000)])).toBe(12000);
    // Exact: (10.01 + 10.02 + 10.02) / 3 = 10.01666...; rounding happens only for display.
    expect(ao5([r(9000), r(10010), r(10020), r(10020), r(20000)])).toBeCloseTo(10016.667, 3);
    expect(ao5([r(10000, "dnf"), r(11000), r(12000), r(13000), r(14000)])).toBe(13000);
    expect(ao5([r(10000, "dnf"), r(11000, "dnf"), r(12000), r(13000), r(14000)])).toBe(DNF);
    expect(ao5([r(10000, "plus2"), r(11000), r(12000), r(13000), r(14000)])).toBeCloseTo(12333.333, 3);
    expect(ao5([r(1), r(2)])).toBeNull();
  });
  it("mo3 and bo3", () => {
    expect(mo3([r(10000), r(11000), r(12005)])).toBeCloseTo(11001.667, 3);
    expect(mo3([r(10000), r(11000), r(12015)])).toBe(11005);
    expect(mo3([r(10000), r(11000, "dnf"), r(12000)])).toBe(DNF);
    expect(mo3([r(1)])).toBeNull();
    expect(bo3([r(30000, "dnf"), r(40000, "plus2"), r(41000)])).toBe(41000);
    expect(bo3([r(1, "dnf"), r(2, "dnf"), r(3, "dnf")])).toBe(DNF);
    expect(bo3([])).toBeNull();
  });
});

describe("formatStat", () => {
  it("formats missing, DNF, averages (rounded) and singles (truncated)", () => {
    expect(formatStat(null)).toBe("-");
    expect(formatStat(undefined, 2)).toBe("-");
    expect(formatStat(DNF)).toBe("DNF");
    expect(formatStat(12345.6)).toBe("12.346");
    expect(formatStat(12345.6, 2)).toBe("12.35");
    expect(formatStat(12345, 2, true)).toBe("12.34");
  });
});
