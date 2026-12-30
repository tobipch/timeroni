import { cube2x2x2, cube3x3x3 } from "cubing/puzzles";
import { describe, expect, it } from "vitest";
import { A_COLOURS, formatMoves, M_SOLVER_STEPS, parseMoves, rotateMoves, solveStep, type Move, type StepId } from "@/lib/solver/firstSteps";
import { solveRow } from "@/lib/solver/solveRow";

type Orbit = { pieces: number[]; orientation: number[] };
type Orbits = { EDGES: Orbit; CORNERS: Orbit };

/** Seeded scrambles of face turns (no face twice in a row). */
function scrambles(nCount: number, nLength: number, aFaces: readonly string[]): string[] {
  let nSeed = 12345;
  const rand = () => (nSeed = (nSeed * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: nCount }, () => {
    const aOut: string[] = [];
    let sPrev = "";
    while (aOut.length < nLength) {
      const sFace = aFaces[Math.floor(rand() * aFaces.length)] as string;
      if (sFace === sPrev) continue;
      sPrev = sFace;
      aOut.push(sFace + (["", "2", "'"][Math.floor(rand() * 3)] as string));
    }
    return aOut.join(" ");
  });
}

/** Slots (cubing.js 3x3 layout) that a step solves, in the frame after its rotation. */
const M_SLOTS: Partial<Record<StepId, { aE: number[]; aC: number[] }>> = {
  cross: { aE: [4, 5, 6, 7], aC: [] },
  xcross: { aE: [4, 5, 6, 7, 8], aC: [4] },
  eocross: { aE: [4, 5, 6, 7], aC: [] },
  fb: { aE: [7, 9, 11], aC: [5, 6] },
  block222: { aE: [4, 5, 8], aC: [4] },
  block223: { aE: [5, 6, 7, 10, 11], aC: [6, 7] },
  eoline: { aE: [4, 6], aC: [] },
};

describe("solver: first steps", () => {
  it("parses face turns only and renames moves for rotations", () => {
    expect(parseMoves(" R U2  F' D2' ")).toEqual([["R", 1], ["U", 2], ["F", 3], ["D", 2]]);
    expect(parseMoves("Rw U")).toBeNull();
    expect(parseMoves("x R")).toBeNull();
    expect(parseMoves("")).toEqual([]);
    // After x2, the old U face is called D; after z, the old R face is called D.
    expect(formatMoves(rotateMoves(parseMoves("U R F") as Move[], "x2"))).toBe("D R B");
    expect(formatMoves(rotateMoves(parseMoves("R") as Move[], "z"))).toBe("D");
    expect(formatMoves(rotateMoves(parseMoves("F") as Move[], "y'"))).toBe("R");
  });

  it("finds the known short cases", () => {
    expect(solveStep([], "cross", "yellow").aMoves).toEqual([]);
    expect(formatMoves(solveStep(parseMoves("F") as Move[], "cross", "yellow").aMoves)).toBe("F'");
    // Only the front right pair is out: another slot is still solved, so the xcross needs nothing.
    expect(solveStep(parseMoves("R U R'") as Move[], "xcross", "yellow").aMoves).toEqual([]);
    expect(solveStep(parseMoves("D2 F2 U' L2 D R2 U2 F2 L2 U' B' L' U' R F' L D2 F2 U' R'") as Move[], "xcross", "yellow").aMoves.length).toBeGreaterThan(0);
    expect(solveStep(parseMoves("R U R'") as Move[], "cross", "yellow").aMoves).toEqual([]);
    const white = solveStep(parseMoves("D2") as Move[], "cross", "white");
    expect(white.sRotation).toBe("x2");
    expect(white.aMoves).toEqual([]);
  });

  it("every 3x3 solution solves its step on cubing.js's cube, and never beats the shorter steps it contains", async () => {
    const kpuzzle = await cube3x3x3.kpuzzle();
    for (const sScramble of scrambles(4, 20, ["U", "R", "F", "D", "L", "B"])) {
      const aMoves = parseMoves(sScramble) as Move[];
      for (const step of ["cross", "xcross", "xxcross", "eocross", "fb", "block222", "block223", "eoline"] as StepId[]) {
        for (const colour of A_COLOURS) {
          const solution = solveStep(aMoves, step, colour);
          const reference = kpuzzle.defaultPattern().applyAlg(solution.sRotation).patternData as unknown as Orbits;
          const done = kpuzzle.defaultPattern().applyAlg(`${sScramble} ${solution.sRotation} ${formatMoves(solution.aMoves)}`).patternData as unknown as Orbits;
          if (step === "xxcross") {
            // Two solved pairs next to the cross: count the solved D slots (corner + its slot edge).
            const aPairs: [number, number][] = [[4, 8], [5, 9], [6, 11], [7, 10]];
            const nSolved = aPairs.filter(([c, e]) => done.CORNERS.pieces[c] === reference.CORNERS.pieces[c] && done.CORNERS.orientation[c] === reference.CORNERS.orientation[c] && done.EDGES.pieces[e] === reference.EDGES.pieces[e] && done.EDGES.orientation[e] === reference.EDGES.orientation[e]).length;
            expect(nSolved, `xxcross ${colour}`).toBeGreaterThanOrEqual(2);
            expect(solution.aMoves.length).toBeGreaterThanOrEqual(solveStep(aMoves, "xcross", colour).aMoves.length);
          }
          const slots = M_SLOTS[step === "xxcross" ? "cross" : step] as { aE: number[]; aC: number[] };
          for (const n of slots.aE) {
            expect(done.EDGES.pieces[n], `${step} ${colour} edge ${n}`).toBe(reference.EDGES.pieces[n]);
            expect(done.EDGES.orientation[n]).toBe(reference.EDGES.orientation[n]);
          }
          for (const n of slots.aC) {
            expect(done.CORNERS.pieces[n], `${step} ${colour} corner ${n}`).toBe(reference.CORNERS.pieces[n]);
            expect(done.CORNERS.orientation[n]).toBe(reference.CORNERS.orientation[n]);
          }
          if (step === "cross") expect(solution.aMoves.length).toBeLessThanOrEqual(8);
          if (step === "xcross") expect(solution.aMoves.length).toBeGreaterThanOrEqual(solveStep(aMoves, "cross", colour).aMoves.length);
          if (step === "eocross") expect(solution.aMoves.length).toBeGreaterThanOrEqual(solveStep(aMoves, "cross", colour).aMoves.length);
        }
      }
    }
  }, 60_000);

  it("EO steps leave every edge oriented for the F / B axis of their frame", async () => {
    const kpuzzle = await cube3x3x3.kpuzzle();
    for (const sScramble of scrambles(3, 20, ["U", "R", "F", "D", "L", "B"])) {
      const aMoves = parseMoves(sScramble) as Move[];
      for (const step of ["eoline", "eocross"] as StepId[]) {
        for (const colour of ["yellow", "white", "red"] as const) {
          const solution = solveStep(aMoves, step, colour);
          // In the step's frame the scramble and the solution together must keep every edge "good": the cube
          // can be solved with <R, L, U, D> only, i.e. the frame's own orientation is 0 everywhere.
          const aFrame = [...rotateMoves(aMoves, solution.sRotation), ...solution.aMoves];
          const done = kpuzzle.defaultPattern().applyAlg(formatMoves(aFrame)).patternData as unknown as Orbits;
          expect(done.EDGES.orientation.every((n) => n === 0), `${step} ${colour}`).toBe(true);
        }
      }
    }
  }, 60_000);

  it("2x2 face and layer: some side shows the colour (layer: with matching sides), on cubing.js's 2x2", async () => {
    const kpuzzle = await cube2x2x2.kpuzzle();
    const aRotations = ["", "y", "y2", "y'"].flatMap((sY) => ["", "x", "x2", "x'", "z", "z'"].map((sB) => `${sB} ${sY}`.trim()));
    for (const sScramble of scrambles(6, 11, ["U", "R", "F"])) {
      const aMoves = parseMoves(sScramble) as Move[];
      for (const step of M_SOLVER_STEPS["222"].map((s) => s.id)) {
        const solution = solveStep(aMoves, step, "yellow");
        expect(solution.aMoves.length).toBeLessThanOrEqual(step === "face" ? 7 : 8);
        const done = kpuzzle.defaultPattern().applyAlg(`${sScramble} ${formatMoves(solution.aMoves)}`);
        const bFound = aRotations.some((sRot) => {
          const turned = (done.applyAlg(sRot).patternData as unknown as Orbits).CORNERS;
          const aBottom = [4, 5, 6, 7].map((n) => turned.pieces[n] as number);
          if (!aBottom.every((p) => p >= 4) || ![4, 5, 6, 7].every((n) => turned.orientation[n] === 0)) return false;
          if (step === "face") return true;
          // Layer: the bottom pieces in solved order up to a D turn.
          const nShift = (aBottom[0] as number) - 4;
          return aBottom.every((p, i) => p === 4 + ((i + nShift) % 4));
        });
        expect(bFound, `${step} for ${sScramble}: ${formatMoves(solution.aMoves)}`).toBe(true);
      }
    }
  }, 60_000);
});

describe("one line of the result list (worker)", () => {
  it("answers like the solver itself, for 3x3 and FTO", () => {
    const direct = solveStep(parseMoves("R U F2 L'") ?? [], "cross", "white");
    expect(solveRow({ sMoves: "R U F2 L'", step: "cross", colour: "white" })).toEqual({ colour: "white", sRotation: direct.sRotation, sMoves: formatMoves(direct.aMoves), nMoves: direct.aMoves.length });
    const fto = solveRow({ sMoves: "R U L", step: "center", colour: "white" });
    expect(fto).toMatchObject({ colour: "white", sRotation: "" });
    expect(fto.sFace).toBeTruthy();
    // Nonsense is a solved puzzle, not a crash of the worker.
    expect(solveRow({ sMoves: "?", step: "cross", colour: "white" }).nMoves).toBe(0);
    expect(solveRow({ sMoves: "?", step: "center", colour: "white" }).nMoves).toBe(0);
  });
});
