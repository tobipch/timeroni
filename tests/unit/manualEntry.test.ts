import { describe, expect, it } from "vitest";
import { addTyped, parseManualTime, togglePenalty, typedView } from "@/lib/timer/manualEntry";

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

describe("typing with the keypad", () => {
  it.each([
    ["1", "0.01"],
    ["128", "1.28"],
    ["1287", "12.87"],
    ["12345", "1:23.45"],
    ["100203", "10:02.03"],
    ["12.3", "12.3"],
    ["1:2", "1:2"],
    ["1287+", "12.87+"],
  ])("%s looks like %s", (sIn, sText) => {
    expect(typedView(sIn).sText).toBe(sText);
  });

  it("a DNF keeps its time", () => {
    expect(typedView("1287d")).toEqual({ sText: "DNF", penalty: "dnf", sDnfTime: "12.87" });
    expect(typedView("d")).toEqual({ sText: "DNF", penalty: "dnf", sDnfTime: "" });
    expect(parseManualTime("1287d")).toEqual({ nTimeMs: 12870, penalty: "dnf" });
    expect(parseManualTime("0d")).toEqual({ nTimeMs: 0, penalty: "dnf" });
    expect(parseManualTime("d")).toEqual({ nTimeMs: 0, penalty: "dnf" });
    expect(parseManualTime("1:60d")).toBeNull();
  });

  it("digits go before the penalty, and not without end", () => {
    expect(addTyped("12+", "8")).toBe("128+");
    expect(addTyped("12d", "8")).toBe("128d");
    expect(addTyped("123456789", "1")).toBe("123456789");
  });

  it("+2 and DNF switch on, off and over", () => {
    expect(togglePenalty("1287", "plus2")).toBe("1287+");
    expect(togglePenalty("1287+", "plus2")).toBe("1287");
    expect(togglePenalty("1287+", "dnf")).toBe("1287d");
    expect(togglePenalty("1287d", "dnf")).toBe("1287");
    expect(togglePenalty("d", "plus2")).toBe("d");
  });
});
