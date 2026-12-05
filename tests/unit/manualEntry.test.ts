import { describe, expect, it } from "vitest";
import { parseManualTime } from "@/lib/timer/manualEntry";

describe("parseManualTime", () => {
  it.each([
    ["1234", 12340],
    ["5", 50],
    ["99", 990],
    ["100", 1000],
    ["12345", 83450],
    ["1000000", 6000000],
    ["6000", 60000],
    ["12.34", 12340],
    ["12,34", 12340],
    ["1:23,45", 83450],
    ["12.3", 12300],
    ["12.345", 12345],
    ["12", 120],
    ["1:23.45", 83450],
    ["1:23", 83000],
    [" 1:02.34 ", 62340],
    ["12 34", 12340],
  ])("%s -> %d ms", (sIn, nMs) => {
    expect(parseManualTime(sIn)).toEqual({ nTimeMs: nMs, penalty: "none" });
  });

  it("plus two and DNF", () => {
    expect(parseManualTime("1234+")).toEqual({ nTimeMs: 12340, penalty: "plus2" });
    expect(parseManualTime("DNF")).toEqual({ nTimeMs: 0, penalty: "dnf" });
    expect(parseManualTime(" dnf ")).toEqual({ nTimeMs: 0, penalty: "dnf" });
  });

  it.each(["", "0", "0.00", "abc", "12a", "1:60", "1:123.4", "16000", "12345678", "1.2.3", "+", "-5", "999:00"])(
    "rejects %j",
    (sIn) => {
      expect(parseManualTime(sIn)).toBeNull();
    },
  );
});
