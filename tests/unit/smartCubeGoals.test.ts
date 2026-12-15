import { describe, expect, it } from "vitest";
import { applyFaceAlg } from "@/lib/algs/cube";
import { caseSetup, getAlgSet } from "@/lib/algs/sets";
import { algGoal } from "@/lib/smartcube/goals";
import { solvedState } from "@/lib/scramble/subsets";

describe("Alg Trainer goals for smart cubes", () => {
  for (const sSet of ["pll", "oll", "coll", "zbll", "cmll"]) {
    it(`${sSet}: the case's algorithm reaches the goal, the case itself does not`, async () => {
      const set = getAlgSet(sSet);
      const goal = algGoal(sSet)!;
      const aCases = await set.load();
      let nChecked = 0;
      let nSeed = 7;
      const rand = () => ((nSeed = (nSeed * 16807) % 2147483647) - 1) / 2147483646;
      for (const c of aCases.slice(0, 40)) {
        const setup = caseSetup(set, c, false, rand);
        if (setup.puzzle !== "333") throw new Error("3x3 set expected");
        const after = applyFaceAlg(setup.state, c.sBase);
        // Algorithms with rotations or slices are not face turns; the generated base algorithm always is.
        if (!after) continue;
        expect(goal(after), c.sName).toBe(true);
        expect(goal(setup.state), c.sName).toBe(false);
        nChecked++;
      }
      expect(nChecked).toBeGreaterThan(10);
      expect(goal(solvedState())).toBe(true);
    });
  }

  it("has no goal for other sets", () => {
    expect(algGoal("cll")).toBeNull();
  });
});
