import { describe, expect, it } from "vitest";
import { A_DYNAMIC_GRADIENTS, currentGradient, dynamicGradientIndex, S_DYNAMIC_GRADIENT_EXPR, STATIC_GRADIENT } from "@/lib/settings/gradient";

describe("gradient", () => {
  it("maps the hours of the day to CubeTime's ten dynamic gradients", () => {
    const aExpected = [9, 9, 0, 0, 0, 0, 1, 1, 2, 3, 4, 4, 5, 5, 6, 6, 7, 7, 7, 8, 8, 9, 9, 9];
    expect(Array.from({ length: 24 }, (_, h) => dynamicGradientIndex(h))).toEqual(aExpected);
  });
  it("static is always the blue gradient; dynamic follows the clock", () => {
    expect(currentGradient(true, new Date(2024, 0, 1, 13))).toEqual(STATIC_GRADIENT);
    expect(currentGradient(false, new Date(2024, 0, 1, 13))).toEqual(A_DYNAMIC_GRADIENTS[5]);
    expect(currentGradient(false, new Date(2024, 0, 1, 1))).toEqual(A_DYNAMIC_GRADIENTS[9]);
  });
  it("the inline-script version gives the same gradient as the module", () => {
    const fromScript = new Function(`return ${S_DYNAMIC_GRADIENT_EXPR};`)() as string[];
    expect(fromScript).toEqual([...currentGradient(false, new Date())]);
  });
});
