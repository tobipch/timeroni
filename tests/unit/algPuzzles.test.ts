import { puzzles } from "cubing/puzzles";
import { describe, expect, it } from "vitest";
import { checkAlg } from "@/lib/algs/check";
import { applyFtoScramble, ftoCase, ftoNet, ftoSetup, ftoSolves, parseFto } from "@/lib/algs/fto";
import { nxnAfter, nxnCase, nxnFace, nxnSetup, nxnSolves, parseNxn } from "@/lib/algs/nxn";
import { A_ALG_SETS, caseSetup, getAlgSet, type AlgCase, type AlgSet } from "@/lib/algs/sets";
import { applyWcaSkewb, parseSkewb, skewbCase, skewbDiagram, skewbRotations, skewbSetup, skewbSolves, solvedSkewb } from "@/lib/algs/skewb";
import { algEditsSchema, parseSettings } from "@/lib/settings/schema";
import { backupJson } from "@/lib/export/formats";
import { parseImport } from "@/lib/import/parse";

const mCases = new Map<string, AlgCase[]>();
async function casesOf(set: AlgSet): Promise<AlgCase[]> {
  const aCached = mCases.get(set.sId);
  if (aCached) return aCached;
  const aCases = await set.load();
  mCases.set(set.sId, aCases);
  return aCases;
}

function seeded(nStart: number): () => number {
  let nSeed = nStart;
  return () => {
    nSeed = (nSeed * 16807) % 2147483647;
    return nSeed / 2147483647;
  };
}

describe("alg sets: listed algorithms", () => {
  it("every set has its cases, and every listed algorithm solves its case (virtual puzzle check)", async () => {
    for (const set of A_ALG_SETS) {
      const aCases = await casesOf(set);
      expect(aCases, set.sId).toHaveLength(set.nCases);
      expect(new Set(aCases.map((c) => c.sName)).size, set.sId).toBe(set.nCases);
      for (const c of aCases) {
        expect(c.sName.length, c.sName).toBeLessThanOrEqual(32);
        expect(c.aAlgs.length, `${set.sId} ${c.sName}`).toBeGreaterThan(0);
        // speedcubedb: the 4 most voted; the user's sheets keep every entry.
        if (set.sSource === "Most used") expect(c.aAlgs.length).toBeLessThanOrEqual(4);
        expect(c.sAlg).toBe(c.aAlgs[0]);
        for (const sAlg of c.aAlgs) expect(checkAlg(set, c, sAlg), `${set.sId} ${c.sName}: ${sAlg}`).toEqual({ bOk: true });
      }
    }
  }, 120_000);

  it("the speedcubedb sets have the most used algorithm first where there is one", async () => {
    const pll = await casesOf(getAlgSet("pll"));
    const t = pll.find((c) => c.sName === "T") as AlgCase;
    expect(t.bSourced).toBe(true);
    expect(t.sAlg).toBe("R U R' U' R' F R2 U' R' U' R U R' F'");
    // CLL O 1 has no community algorithm: our own search's one stays.
    const cll = await casesOf(getAlgSet("cll"));
    const o1 = cll.find((c) => c.sName === "O 1") as AlgCase;
    expect(o1.bSourced).toBe(false);
    expect(o1.aAlgs).toEqual([o1.sBase]);
  });
});

describe("checking typed algorithms", () => {
  it("accepts other algorithms for the case, refuses wrong ones and unknown moves", async () => {
    const pll = getAlgSet("pll");
    const t = (await casesOf(pll)).find((c) => c.sName === "T") as AlgCase;
    expect(checkAlg(pll, t, "R U R' U' R' F R2 U' R' U' R U R' F'")).toEqual({ bOk: true });
    // Rotations, wide turns and an AUF in front are fine.
    expect(checkAlg(pll, t, "U2 y2 L' U' L U L F' L2 U L U L' U' L F")).toEqual({ bOk: true });
    expect(checkAlg(pll, t, "R U R'")).toEqual({ bOk: false, sWhy: "Doesn't solve this case" });
    expect(checkAlg(pll, t, "R Q")).toEqual({ bOk: false, sWhy: 'Unknown move "Q"' });
    expect(checkAlg(pll, t, "  ")).toEqual({ bOk: false, sWhy: "Type an algorithm" });
    // OLL only needs the top colour on top.
    const oll = getAlgSet("oll");
    const sune = (await casesOf(oll)).find((c) => c.sName === "OLL 27") as AlgCase;
    expect(checkAlg(oll, sune, "R U R' U R U2 R'").bOk || checkAlg(oll, sune, "R U2 R' U' R U' R'").bOk).toBe(true);
    // 2x2: a bottom turn before and after is allowed.
    const cll = getAlgSet("cll");
    const c = (await casesOf(cll))[3] as AlgCase;
    expect(checkAlg(cll, c, `D ${c.sAlg} D'`)).toEqual({ bOk: true });
    // Pyraminx, Skewb, 5x5 and FTO.
    const l4e = getAlgSet("l4e");
    const p = (await casesOf(l4e))[0] as AlgCase;
    expect(checkAlg(l4e, p, "X")).toEqual({ bOk: false, sWhy: "Unknown move (use U L R B, u l r b)" });
    expect(checkAlg(l4e, p, p.sAlg)).toEqual({ bOk: true });
    const ns = getAlgSet("skns");
    const n = (await casesOf(ns))[0] as AlgCase;
    expect(checkAlg(ns, n, "R Z")).toEqual({ bOk: false, sWhy: 'Unknown move "Z"' });
    expect(checkAlg(ns, n, "R r")).toEqual({ bOk: false, sWhy: "Doesn't solve this case" });
    const l2e = getAlgSet("l2e");
    const e = (await casesOf(l2e))[0] as AlgCase;
    expect(checkAlg(l2e, e, "Rw' U' R' U R' F R F' Rw")).toEqual({ bOk: true });
    expect(checkAlg(l2e, e, "Rx")).toEqual({ bOk: false, sWhy: 'Unknown move "Rx"' });
    const tcp = getAlgSet("tcp");
    const f = (await casesOf(tcp))[0] as AlgCase;
    expect(checkAlg(tcp, f, "U B' R B R'")).toEqual({ bOk: true });
    expect(checkAlg(tcp, f, "R B' R' B")).toEqual({ bOk: false, sWhy: "Doesn't solve this case" });
    expect(checkAlg(tcp, f, "R Q")).toEqual({ bOk: false, sWhy: 'Unknown move "Q"' });
  });
});

describe("Skewb model", () => {
  it("turns the WCA corners like cubing.js (centres: F R D U L B in cubing.js's order)", async () => {
    const kpuzzle = await (puzzles.skewb as NonNullable<typeof puzzles.skewb>).kpuzzle();
    const aCubingFaces = ["F", "R", "D", "U", "L", "B"];
    const aOurFaces = ["U", "F", "R", "B", "L", "D"];
    for (const sMove of ["R", "U", "L", "B", "R'", "U'"]) {
      const theirs = kpuzzle.defaultPattern().applyAlg(sMove).patternData.CENTERS?.pieces as number[];
      const mine = applyWcaSkewb(solvedSkewb(), sMove);
      // Our centres are the last six slots, ordered -x, +x, -y, +y, -z, +z (L R D U B F).
      const aCentreSlots = ["L", "R", "D", "U", "B", "F"];
      aCubingFaces.forEach((sFace, i) => {
        const sTheirs = aCubingFaces[theirs[i] as number];
        const sMine = aOurFaces[mine[24 + aCentreSlots.indexOf(sFace)] as number];
        expect(sMine, `${sMove}: centre ${sFace}`).toBe(sTheirs);
      });
    }
  });

  it("knows sledge and hedge, parses the sheets' notation and draws the case with a white bottom", () => {
    const after = (s: string) => skewbCase(s);
    expect(after("S")).toEqual(after("R' F R F'"));
    expect(after("H")).toEqual(after("F R' F' R"));
    expect(after("S'")).toEqual(after("F R' F' R"));
    expect(parseSkewb("R (cancel) r/r2' [B]")).toEqual({
      aMoves: [
        { m: "R", n: 1 },
        { m: "r", n: 1 },
        { m: "B", n: 1 },
      ],
    });
    expect(parseSkewb("R U")).toEqual({ sBad: "U" });
    expect(skewbDiagram(solvedSkewb())).toBe("UUUUUFFFFFRRRRRBBBBBLLLLL");
    // A case keeps its solved layer at the bottom: no D (white) sticker in the drawing.
    const sDiagram = skewbDiagram(skewbCase("R' r R r'"));
    expect(sDiagram).toHaveLength(25);
    expect(sDiagram).not.toContain("D");
  });

  it("has every Skewb case once (same state up to a rotation and the colours)", async () => {
    const canonical = (sAlg: string) =>
      skewbRotations(skewbCase(sAlg))
        .map((st) => {
          const aSeen: number[] = [];
          return st.map((n) => (aSeen.includes(n) ? aSeen.indexOf(n) : aSeen.push(n) - 1)).join("");
        })
        .sort()[0];
    for (const [sId, nCases] of [["skns", 131], ["skeg2", 136]] as const) {
      const aCases = await casesOf(getAlgSet(sId));
      expect(aCases).toHaveLength(nCases);
      expect(getAlgSet(sId).nCases).toBe(nCases);
      expect(new Set(aCases.map((c) => canonical(c.sBase))).size, sId).toBe(nCases);
    }
  });

  it("sets up every case with WCA moves from a solved Skewb (any hold), for each face it can start from", async () => {
    const rand = seeded(11);
    for (const sId of ["skns", "skeg2"]) {
      const set = getAlgSet(sId);
      for (const c of await casesOf(set)) {
        const setup = caseSetup(set, c, true, rand);
        if (setup.puzzle !== "skewb") throw new Error("skewb set-up expected");
        expect(setup.sAlg).toMatch(/^([RULB]'? ?)+$/);
        const state = applyWcaSkewb(solvedSkewb(), setup.sAlg);
        expect(
          skewbRotations(state).some((s) => skewbSolves(s, c.sAlg)),
          `${sId} ${c.sName}`,
        ).toBe(true);
      }
    }
    expect(skewbSetup("R' r R r'", () => 0.99)).not.toBe("");
  }, 60_000);

  it("solves a case held any way round the vertical axis", () => {
    const state = skewbCase("y R' r R r'");
    expect(skewbSolves(state, "R' r R r'")).toBe(true);
    expect(skewbSolves(skewbCase("R r"), "R' r R r'")).toBe(false);
  });
});

describe("FTO model", () => {
  it("reads CIF notation with {A,B} rotations, wide and slice turns", () => {
    expect(parseFto("{B,U} R' Rw BRs br")).toEqual({
      aMoves: [{ aRot: ["B", "U"] }, { face: "R", kind: "", n: -1 }, { face: "R", kind: "w", n: 1 }, { face: "BR", kind: "s", n: 1 }, { face: "BR", kind: "w", n: 1 }],
    });
    expect(parseFto("R Q")).toEqual({ sBad: "Q" });
    // A rotation to faces that do not meet is not possible.
    expect(ftoSolves(ftoCase("R"), "{U,D} R'")).toBe(false);
    expect(ftoSolves(ftoCase("R U"), "R U")).toBe(true);
    expect(ftoSolves(ftoCase("U R U"), "R U")).toBe(true);
    expect(ftoSolves(ftoCase("R U"), "U' R'")).toBe(false);
    // A wide turn equals the opposite face turn and a rotation: the set-up has face turns only.
    const sSetup = ftoSetup("Rw U Rw'") as string;
    expect(sSetup).toMatch(/^([A-Z]+'? ?)+$/);
    expect(applyFtoScramble(sSetup)?.join()).toBe(ftoCase("Rw U Rw'").join());
    expect(ftoSetup("Rw")).toBeNull();
    expect(ftoSetup("{U,U} R")).toBeNull();
    expect(applyFtoScramble("Rw")).toBeNull();
  });

  it("lists the second sheet's TCP algorithms after the default, none of them twice", async () => {
    const aCases = await casesOf(getAlgSet("tcp"));
    expect(aCases.map((c) => c.aAlgs.length)).toEqual([3, 3, 2, 2, 2, 2, 3, 1, 2, 1, 2, 3, 4, 1, 1, 1, 1, 1]);
    // Brackets do not count, and R2 is the same turn as R'.
    const same = (sAlg: string) => {
      const parsed = parseFto(sAlg);
      if ("sBad" in parsed) throw new Error(sAlg);
      return JSON.stringify(parsed.aMoves.map((m) => ("aRot" in m ? m : { ...m, n: (m.n + 3) % 3 })));
    };
    for (const c of aCases) expect(new Set(c.aAlgs.map(same)).size, c.sName).toBe(c.aAlgs.length);
  });

  it("sets up each TCP case exactly with face turns, and draws the top half", async () => {
    const set = getAlgSet("tcp");
    const rand = seeded(5);
    for (const c of await casesOf(set)) {
      expect(c.sSetup, c.sName).toBe(ftoSetup(c.sBase));
      expect(applyFtoScramble(c.sSetup ?? "")?.join(), c.sName).toBe(ftoCase(c.sBase).join());
      expect(c.sState).toBe(ftoCase(c.sBase).join());
      expect(c.sNote, c.sName).toBeTruthy();
      const setup = caseSetup(set, c, true, rand);
      if (setup.puzzle !== "fto") throw new Error("fto set-up expected");
      expect(ftoSolves(applyFtoScramble(setup.sScramble) ?? [], c.sAlg), `${c.sName}: ${setup.sScramble}`).toBe(true);
    }
    const aNet = ftoNet();
    expect(aNet).toHaveLength(45);
    expect(aNet.every(([, a]) => a.length === 6)).toBe(true);
  });
});

describe("5x5 model", () => {
  it("sets up each L2E case without rotations, and the diagram shows that state", async () => {
    const set = getAlgSet("l2e");
    const rand = seeded(3);
    for (const c of await casesOf(set)) {
      const sSetup = c.sSetup ?? "";
      expect(sSetup).not.toMatch(/[xyzMES]/);
      const state = nxnAfter(5, sSetup);
      expect(nxnSolves(5, state, c.sAlg), c.sName).toBe(true);
      expect((["U", "F", "R", "B", "L"] as const).map((f) => nxnFace(5, state, f)).join("|")).toBe(c.sState);
      const setup = caseSetup(set, c, true, rand);
      if (setup.puzzle !== "555") throw new Error("555 set-up expected");
      expect(nxnSolves(5, nxnAfter(5, setup.sScramble), c.sAlg), setup.sScramble).toBe(true);
    }
  });

  it("names turns of every kind and keeps rotations out of set-ups", () => {
    expect(nxnSetup(5, "x' M' U' R' U R' F R F' M x")).toBe("3R U R' U' R B' R B 3R'");
    expect(nxnSetup(5, "Lw 3Rw' r 2L 3L")).toBe("3R 2L' 2R' 3Rw Lw'");
    expect(nxnSetup(5, "z 3Rw2 z'")).toBe("3Uw2");
    expect(nxnSetup(5, "y R y'")).toBe("B'");
    expect(parseNxn(5, "R Rw 3Rw 2R r M E S x y z R2'")).not.toHaveProperty("sBad");
    expect(parseNxn(5, "9R")).toEqual({ sBad: "9R" });
    expect(parseNxn(2, "M")).toEqual({ sBad: "M" });
    // SiGN r is two layers on a 3x3.
    expect(nxnCase(3, "r")).toEqual(nxnCase(3, "Rw"));
    expect(nxnSolves(3, nxnCase(3, "U R U2"), "R")).toBe(true);
    expect(nxnSolves(3, nxnCase(3, "R U"), "U' R'")).toBe(false);
  });
});

describe("own algorithms: settings and backup", () => {
  it("keeps valid entries and drops invalid ones one by one", () => {
    expect(algEditsSchema.parse({ "pll:T": "R U R'", "bad key": "R", "pll:J": 5, "oll:OLL 1": "" })).toEqual({ "pll:T": "R U R'" });
    expect(algEditsSchema.parse("nope")).toEqual({});
    expect(parseSettings({ algEdits: { "skns:1a": "R' r R r'" } }).algEdits).toEqual({ "skns:1a": "R' r R r'" });
  });

  it("travel in the Timeroni backup and come back on import", async () => {
    const sJson = backupJson([], 0, { "pll:T": "R U R'" });
    const parsed = await parseImport(sJson);
    expect(parsed.format === "backup" && parsed.algEdits).toEqual({ "pll:T": "R U R'" });
    // Without own algorithms the field is left out.
    expect(JSON.parse(backupJson([], 0))).not.toHaveProperty("algEdits");
    const old = await parseImport(JSON.stringify({ format: "timeroni-backup", version: 1, sessions: [], solves: [] }));
    expect(old.format === "backup" && old.algEdits).toEqual({});
  });
});

describe("edge paths of the puzzle models", () => {
  it("treats unparsable algorithms as no moves and rejects them in checks", () => {
    expect(ftoSolves(ftoCase("R"), "R Q")).toBe(false);
    expect(ftoCase("Q")).toEqual(ftoCase(""));
    expect(applyFtoScramble("R Q")).toEqual(applyFtoScramble(""));
    expect(applyFtoScramble("Rw")).toBeNull();
    expect(skewbCase("Q")).toEqual(solvedSkewb());
    expect(skewbSolves(skewbCase("R"), "Q")).toBe(false);
    expect(parseNxn(5, "6Rw")).toEqual({ sBad: "6Rw" });
    expect(nxnCase(3, "Q")).toEqual(nxnCase(3, ""));
  });

  it("handles inverse macros, full turns and unknown WCA tokens on the Skewb", () => {
    expect(skewbSolves(skewbCase("S"), "S' S S")).toBe(true);
    expect(skewbCase("R3")).toEqual(solvedSkewb());
    expect(applyWcaSkewb(solvedSkewb(), "Q R R'")).toEqual(solvedSkewb());
    expect(skewbSetup("R3 x4", Math.random)).toBe("");
  });

  it("sets up FTO and 5x5 cases without random top turns", async () => {
    for (const sId of ["tcp", "l2e"]) {
      const set = getAlgSet(sId);
      const [c] = await casesOf(set);
      const setup = caseSetup(set, c as AlgCase, false);
      expect("sScramble" in setup && setup.sScramble).toBe((c as AlgCase).sSetup);
    }
  });
});
