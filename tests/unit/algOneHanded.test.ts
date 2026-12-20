import { describe, expect, it } from "vitest";
import { A_ALG_SETS, getAlgSet, pickerPuzzleOf, setsOf } from "@/lib/algs/sets";
import { baseSetId, trainSetName } from "@/lib/algs/setNames";
import { parseTrainer, selectedOf, timesKey, withSelected } from "@/lib/algs/trainer";

describe("Alg Trainer One Handed", () => {
  it("offers the 3x3 sets under their own training keys", () => {
    const a3 = A_ALG_SETS.filter((s) => s.puzzle === "333");
    const aOh = setsOf("oh");
    expect(aOh.map((x) => x.set)).toEqual(a3);
    expect(aOh.map((x) => x.sKey)).toEqual(a3.map((s) => `oh${s.sId}`));
    expect(setsOf("333").map((x) => x.sKey)).toEqual(a3.map((s) => s.sId));
  });

  it("resolves a training key to its set, puzzle and name", () => {
    expect(getAlgSet("ohzbll")).toBe(getAlgSet("zbll"));
    expect(pickerPuzzleOf("ohpll")).toBe("oh");
    expect(pickerPuzzleOf("pll")).toBe("333");
    expect(pickerPuzzleOf("cll")).toBe("222");
    expect(baseSetId("oholl")).toBe("oll");
    expect(baseSetId("oll")).toBe("oll");
    expect(trainSetName("ohcmll")).toBe("OH CMLL");
    expect(trainSetName("eg1")).toBe("EG-1");
    expect(trainSetName("xyz")).toBe("XYZ");
  });

  it("keeps OH chosen cases and times apart from the two-handed ones", () => {
    const aCases = [
      { sName: "Aa", sGroup: "g" },
      { sName: "Ub", sGroup: "g" },
    ];
    const state = withSelected(parseTrainer({}), "ohpll", ["Ub"]);
    expect(selectedOf(state, "ohpll", aCases)).toEqual(["Ub"]);
    expect(selectedOf(state, "pll", aCases)).toEqual(["Aa", "Ub"]);
    expect(timesKey("ohpll", "Aa")).toBe("ohpll:Aa");
  });
});
