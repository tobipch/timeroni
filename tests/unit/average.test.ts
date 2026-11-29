import { describe, expect, it } from "vitest";
import { ao5, bo3, DNF, effectiveMs, mo3, roundAverageMs } from "@/lib/stats/average";
import type { Penalty } from "@/lib/timer/time";

const r = (timeMs: number, penalty: Penalty = "none") => ({ timeMs, penalty });

describe("averages", () => {
  it("effectiveMs", () => {
    expect(effectiveMs(r(10000))).toBe(10000);
    expect(effectiveMs(r(10000, "plus2"))).toBe(12000);
    expect(effectiveMs(r(10000, "dnf"))).toBe(DNF);
  });
  it("roundAverageMs rounds half up to 1/100 s, to seconds from 10 minutes", () => {
    expect(roundAverageMs(12344)).toBe(12340);
    expect(roundAverageMs(12345)).toBe(12350);
    expect(roundAverageMs(12346.67)).toBe(12350);
    expect(roundAverageMs(599_994)).toBe(599_990);
    expect(roundAverageMs(599_995)).toBe(600_000);
    expect(roundAverageMs(600_499)).toBe(600_000);
    expect(roundAverageMs(600_500)).toBe(601_000);
    expect(roundAverageMs(DNF)).toBe(DNF);
  });
  it("ao5", () => {
    expect(ao5([r(10000), r(11000), r(12000), r(13000), r(14000)])).toBe(12000);
    // 10.01, 10.02, 10.02 -> 10.0166.. -> 10.02
    expect(ao5([r(9000), r(10010), r(10020), r(10020), r(20000)])).toBe(10020);
    expect(ao5([r(10000, "dnf"), r(11000), r(12000), r(13000), r(14000)])).toBe(13000);
    expect(ao5([r(10000, "dnf"), r(11000, "dnf"), r(12000), r(13000), r(14000)])).toBe(DNF);
    expect(ao5([r(10000, "plus2"), r(11000), r(12000), r(13000), r(14000)])).toBe(12330);
    expect(ao5([r(1), r(2)])).toBeNull();
  });
  it("mo3 and bo3", () => {
    expect(mo3([r(10000), r(11000), r(12005)])).toBe(11000);
    expect(mo3([r(10000), r(11000), r(12015)])).toBe(11010);
    expect(mo3([r(10000), r(11000, "dnf"), r(12000)])).toBe(DNF);
    expect(mo3([r(1)])).toBeNull();
    expect(bo3([r(30000, "dnf"), r(40000, "plus2"), r(41000)])).toBe(41000);
    expect(bo3([r(1, "dnf"), r(2, "dnf"), r(3, "dnf")])).toBe(DNF);
    expect(bo3([])).toBeNull();
  });
});
