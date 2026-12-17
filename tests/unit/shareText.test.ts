import { describe, expect, it } from "vitest";
import { averageShareText } from "@/lib/stats/shareText";

describe("averageShareText", () => {
  it("lists the times newest first with trimmed ones in parentheses", () => {
    const sText = averageShareText("AO5", "11.000", [
      { sTime: "13.000", bTrimmed: true, sScramble: "R U" },
      { sTime: "11.000", bTrimmed: false, sScramble: "" },
      { sTime: "9.000", bTrimmed: true, sScramble: "F2" },
    ]);
    expect(sText).toBe(
      "AO5: 11.000\n\nTime List:\n1. (13.000):\tR U\n2. 11.000:\tRetrieving scramble failed.\n3. (9.000):\tF2",
    );
  });
  it("without times or average", () => {
    expect(averageShareText("AO5", null, [])).toBe("No times to show.");
  });
});
