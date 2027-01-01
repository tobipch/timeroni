import { describe, expect, it } from "vitest";
import { A_ALG_SETS, getAlgSet, pickerPuzzleOf, setsOf } from "@/lib/algs/sets";
import { A_OH_SETS, baseSetId, splitOhAlgs, trainSetName } from "@/lib/algs/setNames";
import { parseTrainer, selectedOf, timesKey, withSelected } from "@/lib/algs/trainer";
import { backupJson } from "@/lib/export/formats";
import { parseImport } from "@/lib/import/parse";
import { parseSettings } from "@/lib/settings/schema";
import { syncedSettingsSchema } from "@/lib/sync/protocol";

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

  it("gives One Handed a copy of the algorithms both shared before, once", () => {
    expect([...A_OH_SETS].sort()).toEqual(setsOf("oh").map((x) => x.set.sId).sort());
    expect(splitOhAlgs({ "pll:T": "A", "pll:Y": "B", "ohpll:Y": "C", "cll:1": "D" })).toEqual({ "pll:T": "A", "ohpll:T": "A", "pll:Y": "B", "ohpll:Y": "C", "cll:1": "D" });
    const settings = parseSettings({ algEdits: { "pll:T": "R U R'" } });
    expect(settings.algEdits).toEqual({ "pll:T": "R U R'", "ohpll:T": "R U R'" });
    // From then on apart: a reset for One Handed stays reset.
    expect(parseSettings({ ...settings, algEdits: { "pll:T": "R U R'" } }).algEdits).toEqual({ "pll:T": "R U R'" });
    // Synced settings of a device with an older version are split on arrival.
    const remote = syncedSettingsSchema.parse({ algEdits: { "oll:OLL 1": "F R" } });
    expect(parseSettings({ ...settings, ...remote }).algEdits).toEqual({ "oll:OLL 1": "F R", "oholl:OLL 1": "F R" });
  });

  it("splits an old backup and takes a new one as it is", async () => {
    const edits = async (sJson: string) => {
      const parsed = await parseImport(sJson);
      return parsed.format === "backup" ? parsed.algEdits : null;
    };
    const sNew = backupJson([], 0, { "pll:T": "R U R'" });
    expect(await edits(sNew)).toEqual({ "pll:T": "R U R'" });
    expect(await edits(JSON.stringify({ ...JSON.parse(sNew), bOhAlgsSplit: undefined }))).toEqual({ "pll:T": "R U R'", "ohpll:T": "R U R'" });
  });
});
