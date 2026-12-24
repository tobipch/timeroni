import { describe, expect, it } from "vitest";
import { checkAlg } from "@/lib/algs/check";
import { learnStateSchema } from "@/lib/algs/learn";
import { caseSetup, getAlgSet, groupsOf, type AlgCase, type AlgSet } from "@/lib/algs/sets";
import { parseSq1, sq1Case, sq1Setup, sq1Slices, sq1Turns } from "@/lib/algs/sq1";
import { parseTrainer, selectedOf, withSelected } from "@/lib/algs/trainer";
import { applySquare1, solvedSquare1, square1Scramble } from "@/lib/scramble/square1";
import { square1Layers } from "@/lib/scramble/square1Image";
import { algEditsSchema } from "@/lib/settings/schema";
import { seededRandom } from "./support/syncSamples";

const set = getAlgSet("sq1pbl");
const caseOf = (aCases: AlgCase[], sName: string) => aCases.find((c) => c.sName === sName) as AlgCase;
const slices = (s: string) => s.split("/").length - 1;
const algSlices = (sAlg: string) => {
  const parsed = parseSq1(sAlg);
  return "sBad" in parsed ? NaN : sq1Slices(parsed.aMoves);
};
const scrambleOf = (theSet: AlgSet, c: AlgCase, bTurns: boolean, rand: () => number, sAlg?: string): string => {
  const setup = caseSetup(theSet, c, bTurns, rand, sAlg);
  if (setup.puzzle !== "sq1") throw new Error("Square-1 set-up expected");
  return setup.sScramble;
};

describe("Square-1 notation", () => {
  it("reads the sheet's short notation as turns", () => {
    expect(sq1Turns("10 u2 M' D3 -10")).toBe("1,0/5,-1/-1,-1/0,3/0,-3/0,3/-1,0");
    // Triggers bring their own slices; what turns the layers in and out counts only at the ends.
    expect(sq1Turns("JJ 4-1 bjj -11")).toBe("/0,-3/3,3/-3,0/4,-1/-3,0/3,3/0,-3/-1,1");
    expect(sq1Turns("jJ")).toBe("1,0/0,-3/3,3/-3,0/-1,0");
    expect(sq1Turns("10\\30Adj E -10")).toBe("1,0/3,0/-1,-1/-2,1/3,-3/-1,0");
    expect(sq1Turns("0-1 Jr 01 bJJ")).toBe("0,-1/-3,-3/1,-2/-1,2/3,3/0,1/-3,0/3,3/0,-3/");
    expect(sq1Turns("jR")).toBe("1,0/-3,-3/2,-1/-2,1/3,3/-1,0");
    expect(sq1Turns("RJ")).toBe("/3,3/1,-2/-1,2/-3,-3/");
    expect(sq1Turns("bRj")).toBe("0,-1/-3,-3/-2,1/2,-1/3,3/0,1");
    expect(sq1Turns("10 U2D' -10")).toBe("1,0/6,-3/-1,0");
    // Without a turn to set off with, the algorithm starts with the slice.
    expect(sq1Turns("W W 0-1 E E' 01")).toBe("/3,0/-3,0/3,0/-3,0/0,-1/3,-3/-3,3/0,1");
  });

  it("reads plain turns too, and names what it does not know", () => {
    expect(sq1Turns("(1, 0) / (5, -1) / (-1, 0)")).toBe("1,0/5,-1/-1,0");
    expect(sq1Turns("1,0/-7,12/-1,0")).toBe("1,0/5,0/-1,0");
    expect(parseSq1("10 Q -10")).toEqual({ sBad: "Q" });
    expect(parseSq1("10 bNJ -10")).toEqual({ sBad: "bNJ" });
    expect(parseSq1("1,0/3/")).toEqual({ sBad: "3" });
    expect(sq1Setup("10 Q")).toBe("");
    expect(sq1Turns("10 Q")).toBe("10 Q");
    expect(sq1Setup("10 u U' -10", true)).toBe("1,0/3,0/-2,1/-1,0");
  });
});

describe("Square-1 PBL", () => {
  it("has every pair of layers once: 967 cases, each solved by all its algorithms", async () => {
    const aCases = await set.load();
    expect(aCases).toHaveLength(967);
    const aKeys = aCases.map((c) => sq1Case(c.sAlg));
    expect(aKeys.every((k) => k.sTop && k.sBottom)).toBe(true);
    expect(new Set(aKeys.map((k) => `${k.sTop}|${k.sBottom}`)).size).toBe(967);
    // The name stands for the same layer everywhere: 44 top and 44 bottom names, one state each.
    for (const i of [0, 1]) {
      const m = new Map<string, Set<string>>();
      aCases.forEach((c, n) => {
        const sName = c.sName.split("/")[i] as string;
        m.set(sName, (m.get(sName) ?? new Set()).add((i === 0 ? aKeys[n]?.sTop : aKeys[n]?.sBottom) as string));
      });
      expect(m.size).toBe(44);
      expect([...m.values()].every((s) => s.size === 1)).toBe(true);
    }
    expect(set.aGroups?.map((s) => aCases.filter((c) => c.sGroup === s).length)).toEqual([63, 160, 371, 275, 98]);
    expect([...groupsOf(aCases)].sort()).toEqual([...(set.aGroups ?? [])].sort());
  });

  it("draws both layers held as the algorithm starts (headlights where the sheet's angle column says)", async () => {
    /** Side whose outer two corner stickers have one colour: B, R, F, L of the top; front up for the bottom. */
    const headlights = (aLayer: ReturnType<typeof square1Layers>["aTop"], sSides: string) => {
      const aStickers = aLayer.map((p) => ({ sColour: p.sColour, x: p.aPoints.reduce((n, q) => n + q[0], 0) / p.aPoints.length, y: p.aPoints.reduce((n, q) => n + q[1], 0) / p.aPoints.length }));
      const at = (nX: number, nY: number) => aStickers.reduce((a, b) => ((a.x - nX) ** 2 + (a.y - nY) ** 2 <= (b.x - nX) ** 2 + (b.y - nY) ** 2 ? a : b)).sColour;
      const aSides = [at(-55, -85) === at(55, -85), at(85, -55) === at(85, 55), at(-55, 85) === at(55, 85), at(-85, -55) === at(-85, 55)];
      return [...sSides].filter((_, i) => aSides[i]).join("");
    };
    const aCases = await set.load();
    for (const [sName, sTop, sBottom] of [["Ga/-", "L", "FRBL"], ["Ga/Aa", "F", "R"], ["Gb/Aa", "R", "B"]] as const) {
      const { aTop, aBottom } = square1Layers(sq1Setup(caseOf(aCases, sName).sAlg));
      expect(aTop.length + aBottom.length).toBe(8 * 2 + 8 * 3);
      expect([headlights(aTop, "BRFL"), headlights(aBottom, "FRBL")], sName).toEqual([sTop, sBottom]);
    }
  });

  it("checks typed algorithms in either notation, whatever the middle layer does", async () => {
    const c = caseOf(await set.load(), "Adj/Opp");
    expect(checkAlg(set, c, c.sAlg)).toEqual({ bOk: true });
    expect(checkAlg(set, c, sq1Turns(c.sAlg))).toEqual({ bOk: true });
    expect(checkAlg(set, c, `3,-3/${sq1Turns(c.sAlg)}`).bOk).toBe(false);
    expect(checkAlg(set, c, "1,0/3,0/-1,0")).toEqual({ bOk: false, sWhy: "Doesn't solve this case" });
    expect(checkAlg(set, c, "(0,3)(1,0)/(3,0)/")).toEqual({ bOk: false, sWhy: "Doesn't solve this case" });
    // Without the last turn, which only lines the layers up.
    expect(checkAlg(set, c, sq1Turns(c.sAlg).replace(/-?\d,-?\d$/, ""))).toEqual({ bOk: true });
    expect(checkAlg(set, c, "2,0/3,0/")).toEqual({ bOk: false, sWhy: "A slice is blocked" });
    expect(checkAlg(set, c, "10 Q")).toEqual({ bOk: false, sWhy: 'Unknown move "Q"' });
  });

  it("the scramble is the shortest way into the case; the algorithm shown solves it with the middle layer", async () => {
    const rand = seededRandom(5);
    const aCases = await set.load();
    let nTotal = 0;
    for (const c of aCases) {
      const sScramble = scrambleOf(set, c, true, rand);
      nTotal += slices(sScramble);
      expect(slices(sScramble), c.sName).toBeLessThanOrEqual(algSlices(c.sAlg));
      expect(sScramble, c.sName).toMatch(/^(\(-?\d, -?\d\) )?\/( \(-?\d, -?\d\) \/)*( \(-?\d, -?\d\))?$/);
      // Scrambled and solved from one of the ways to hold the layers, the middle layer is solved too.
      expect((slices(sScramble) + algSlices(c.sAlg)) % 2, c.sName).toBe(0);
      expect(checkAlg(set, c, sq1Setup(sScramble)), c.sName).toEqual({ bOk: true });
    }
    // 7.13 on average (own exact search: nothing shorter exists for any of them).
    expect(nTotal).toBe(6896);
    // A shorter way than the sheet's algorithms, where there is one.
    expect(slices(scrambleOf(set, caseOf(aCases, "Ga/Gd"), true, rand))).toBe(6);
    // An own algorithm with an odd number of slices more: its own way back, so that the middle layer ends solved.
    const c = caseOf(aCases, "Adj/Opp");
    const sOwn = `6,0/6,0/6,0/${sq1Turns(c.sAlg)}`;
    expect(slices(scrambleOf(set, c, false, rand, sOwn)) % 2).toBe(algSlices(sOwn) % 2);
  }, 60_000);

  it("the scramble types have no two slices that cancel either", () => {
    const rand = seededRandom(9);
    for (let i = 0; i < 30; i++) expect(square1Scramble("sq1pll", rand)).not.toContain("/ /");
  }, 60_000);

  it("starts with the short cases, and keeps a choice, edits and progress of all 967", async () => {
    const aCases = await set.load();
    const fresh = parseTrainer({ sSet: "sq1pbl" });
    expect(selectedOf(fresh, "sq1pbl", aCases)).toHaveLength(63);
    const aAll = aCases.map((c) => c.sName);
    const kept = parseTrainer(JSON.parse(JSON.stringify(withSelected(fresh, "sq1pbl", aAll))));
    expect(selectedOf(kept, "sq1pbl", aCases)).toEqual(aAll);
    expect(Object.keys(algEditsSchema.parse(Object.fromEntries(aCases.map((c) => [`sq1pbl:${c.sName}`, c.sAlg]))))).toHaveLength(967);
    expect(Object.keys(learnStateSchema.parse(Object.fromEntries(aCases.map((c) => [`sq1pbl:${c.sName}`, [1, 2, 3, 4]]))))).toHaveLength(967);
  });
});

describe("Square-1 EO, CP and EP", () => {
  it("have every pair of layers of their step once", async () => {
    for (const [sId, goal, nCases] of [["sq1eo", "edgeLayers", 7], ["sq1cp", "corners", 8], ["sq1ep", "all", 49]] as const) {
      const aCases = await getAlgSet(sId).load();
      const aKeys = aCases.map((c) => sq1Case(c.sAlg, goal));
      expect(aKeys.every((k) => k.sTop && k.sBottom), sId).toBe(true);
      expect(new Set(aKeys.map((k) => `${k.sTop}|${k.sBottom}`)).size, sId).toBe(nCases);
      // All chosen at the start, as in every small set.
      expect(selectedOf(parseTrainer({ sSet: sId }), sId, aCases)).toHaveLength(nCases);
    }
  });

  it("EP cases have the names they have in PBL", async () => {
    const mPbl = new Map((await set.load()).map((c) => [c.sName, sq1Case(c.sAlg)]));
    for (const c of await getAlgSet("sq1ep").load()) expect(sq1Case(c.sAlg), c.sName).toEqual(mPbl.get(c.sName.replace(" / ", "/").replace("Solved", "-")));
  });

  it("the scramble is the algorithm shown backwards: it solves the whole puzzle", async () => {
    const solved = solvedSquare1();
    for (const sId of ["sq1eo", "sq1cp"] as const) {
      const theSet = getAlgSet(sId);
      for (const c of await theSet.load()) {
        for (const sAlg of c.aAlgs) expect(applySquare1(solved, `${scrambleOf(theSet, c, false, Math.random, sAlg)} ${sq1Setup(sq1Setup(sAlg))}`), c.sName).toEqual(solved);
      }
    }
  });

  it("EO and CP accept algorithms that move what comes later, and refuse others", async () => {
    const eo = getAlgSet("sq1eo");
    const ii = caseOf(await eo.load(), "I-I");
    // Another EO with a corner swap behind it.
    expect(checkAlg(eo, ii, "(1,0)/(-1,-1)/(0,1)/(3,-3)/(-3,3)/")).toEqual({ bOk: true });
    expect(checkAlg(eo, ii, "/3,-3/-3,3/")).toEqual({ bOk: false, sWhy: "Doesn't solve this case" });
    const cp = getAlgSet("sq1cp");
    const oo = caseOf(await cp.load(), "Opp / Opp");
    expect(checkAlg(cp, oo, "/3,-3/-3,3/")).toEqual({ bOk: true });
    expect(checkAlg(cp, oo, "/-3,0/3,3/0,-3/")).toEqual({ bOk: false, sWhy: "Doesn't solve this case" });
  });
});
