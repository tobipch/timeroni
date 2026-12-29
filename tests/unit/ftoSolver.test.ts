import { puzzles } from "cubing/puzzles";
import { describe, expect, it } from "vitest";
import { A_FTO_COLOURS, formatFtoMoves, parseFtoMoves, solveFtoStep, type FtoColour, type FtoMove, type FtoStep } from "@/lib/solver/ftoSteps";
import { seededRandom } from "./support/syncSamples";

const A_STEPS: readonly FtoStep[] = ["center", "triple", "block"];
const solveFirstCenter = (aScramble: readonly FtoMove[], colour: FtoColour) => solveFtoStep(aScramble, "center", colour);
const A_FACES = ["U", "F", "R", "L", "B", "D", "BR", "BL"] as const;
/** Fills of cubing.js's scramble image. */
const M_FILL: Record<string, string> = { white: "#ffffff", yellow: "#f4f400", green: "#44ee00", blue: "#2266ff", red: "red", orange: "#ff8000", purple: "#8800dd", grey: "#aaaaaa" };

/** cubing.js's FTO: the stickers of the image by face, and which sticker a slot shows after an algorithm. */
async function reference() {
  const fto = puzzles.fto;
  if (!fto) throw new Error("No FTO in cubing.js");
  const kpuzzle = await fto.kpuzzle();
  const sSvg = await fto.svg();
  const mSticker = new Map<string, { sFace: string; sFill: string }>();
  let sFace = "";
  for (const m of sSvg.matchAll(/<g id="([^"]+)"|polygon id="([^"]+)" style="fill: ([^;]+)/g)) {
    if (m[1]) sFace = m[1];
    else mSticker.set(m[2] as string, { sFace, sFill: m[3] as string });
  }
  const shown = (sAlg: string) => {
    const data = kpuzzle.algToTransformation(sAlg).transformationData;
    return (sId: string): string => {
      const [, sOrbit, sSlot, sOri] = /^(.*)-l(\d+)-o(\d)$/.exec(sId) as unknown as [string, string, string, string];
      const nOri = kpuzzle.definition.orbits.find((o) => o.orbitName === sOrbit)?.numOrientations as number;
      const orbit = data[sOrbit] as { permutation: number[]; orientationDelta: number[] };
      return `${sOrbit}-l${orbit.permutation[Number(sSlot)]}-o${(Number(sOri) - (orbit.orientationDelta[Number(sSlot)] as number) + nOri) % nOri}`;
    };
  };
  return { mSticker, shown };
}

const randomMoves = (nLength: number, rand: () => number): FtoMove[] => Array.from({ length: nLength }, () => [A_FACES[Math.floor(rand() * 8)] as FtoMove[0], rand() < 0.5 ? 1 : 2]);

// Generous timeouts: with coverage the first block search is many times slower.
describe("solver: FTO first steps", () => {
  it("parses face turns only", () => {
    expect(parseFtoMoves(" U BR' BL2 D2' ")).toEqual([["U", 1], ["BR", 2], ["BL", 2], ["D", 1]]);
    expect(parseFtoMoves("Rw U")).toBeNull();
    expect(parseFtoMoves("")).toEqual([]);
    expect(formatFtoMoves(parseFtoMoves("U BR' BL2") as FtoMove[])).toBe("U BR' BL'");
  });

  it("known short cases", () => {
    for (const colour of A_FTO_COLOURS) expect(solveFirstCenter([], colour).aMoves).toEqual([]);
    expect(solveFirstCenter([["U", 1]], "white").aMoves).toEqual([]);
    expect(solveFirstCenter([["R", 1]], "white")).toEqual({ aMoves: [["R", 2]], face: "U" });
  });

  it("every solution makes the center on cubing.js's FTO, on the face it names", async () => {
    const { mSticker, shown } = await reference();
    const rand = seededRandom(3);
    for (let i = 0; i < 25; i++) {
      const aScramble = randomMoves(30, rand);
      for (const colour of A_FTO_COLOURS) {
        const { aMoves, face } = solveFirstCenter(aScramble, colour);
        const at = shown(`${formatFtoMoves(aScramble)} ${formatFtoMoves(aMoves)}`);
        const aInner = [...mSticker].filter(([sId, s]) => s.sFace === face && !sId.startsWith("C4RNER")).map(([sId]) => sId);
        expect(aInner).toHaveLength(6);
        for (const sId of aInner) expect(mSticker.get(at(sId))?.sFill, `${colour}: ${formatFtoMoves(aScramble)}`).toBe(M_FILL[colour]);
        // The edges are in the right order: a turned solved puzzle has the same three neighbours next to each other.
        const aEdges = aInner.filter((sId) => sId.startsWith("EDGES"));
        const home = mSticker.get(at(aEdges[0] as string))?.sFace as string;
        const aHomeEdges = [...mSticker].filter(([sId, s]) => s.sFace === home && sId.startsWith("EDGES")).map(([sId]) => sId);
        const cycle = (sFace: string, aFrom: string[]) => {
          const turned = shown(sFace);
          const [a] = aFrom as [string];
          return [a, turned(a), turned(turned(a))];
        };
        const aGot = cycle(face, aEdges).map(at);
        const aWant = cycle(home, aHomeEdges);
        const n = aWant.indexOf(aGot[0] as string);
        expect(aGot).toEqual([0, 1, 2].map((k) => aWant[(n + k) % 3]));
      }
    }
  });

  it("triples: the corner and its two triangles fit the center on cubing.js's FTO", async () => {
    const { mSticker, shown } = await reference();
    // The turns that move each sticker, and the stickers of the image by face.
    const aTurned = A_FACES.map((face) => shown(face));
    const mTurns = new Map([...mSticker.keys()].map((sId) => [sId, A_FACES.filter((_, i) => aTurned[i]?.(sId) !== sId)]));
    const on = (sFace: string, sKind: string) => [...mSticker].filter(([sId, s]) => s.sFace === sFace && sId.startsWith(sKind)).map(([sId]) => sId);
    const piece = (sId: string) => sId.replace(/-o\d$/, "");
    const rand = seededRandom(9);
    for (let i = 0; i < 4; i++) {
      const aScramble = randomMoves(30, rand);
      for (const colour of A_FTO_COLOURS) {
        const aLengths = A_STEPS.map((step) => {
          const { aMoves, face } = solveFtoStep(aScramble, step, colour);
          const at = shown(`${formatFtoMoves(aScramble)} ${formatFtoMoves(aMoves)}`);
          const fill = (sId: string) => mSticker.get(at(sId))?.sFill;
          for (const sId of [...on(face, "EDGES"), ...on(face, "CENTERS")]) expect(fill(sId)).toBe(M_FILL[colour]);
          const nTriples = on(face, "C4RNER").filter((sCorner) => {
            if (fill(sCorner) !== M_FILL[colour]) return false;
            // The two neighbour faces at this corner: edge, triangle and corner sticker there show one colour.
            const aSides = on(face, "EDGES").flatMap((sEdge) => [...mSticker].filter(([sId, s]) => s.sFace !== face && piece(sId) === piece(sEdge)));
            const aHere = aSides.flatMap(([sEdge, { sFace }]) => {
              const sCornerSide = on(sFace, "C4RNER").find((sId) => piece(sId) === piece(sCorner));
              const sTriangle = on(sFace, "CENTERS").find((sId) => mTurns.get(sId)?.includes(face as FtoMove[0]) && mTurns.get(sId)?.every((f) => mTurns.get(sCorner)?.includes(f)));
              return sCornerSide && sTriangle ? [[sEdge, sCornerSide, sTriangle].map(fill)] : [];
            });
            expect(aHere).toHaveLength(2);
            return aHere.every((a) => new Set(a).size === 1);
          }).length;
          expect(nTriples, `${step} ${colour}: ${formatFtoMoves(aScramble)}`).toBeGreaterThanOrEqual(A_STEPS.indexOf(step));
          return aMoves.length;
        });
        expect(aLengths).toEqual([...aLengths].sort((x, y) => x - y));
      }
    }
  }, 60_000);

  it("lengths are exact distances: some move gets one closer and none changes the length by more than one", () => {
    const rand = seededRandom(5);
    for (const [step, nCount] of [["center", 200], ["triple", 60], ["block", 3]] as const) {
      for (let i = 0; i < nCount; i++) {
        const aScramble = randomMoves(30, rand);
        const colour = A_FTO_COLOURS[i % 8] as FtoColour;
        const nMoves = solveFtoStep(aScramble, step, colour).aMoves.length;
        const aNext = A_FACES.flatMap((face) => ([1, 2] as const).map((k) => solveFtoStep([...aScramble, [face, k]], step, colour).aMoves.length));
        expect(Math.min(...aNext)).toBe(Math.max(0, nMoves - 1));
        expect(Math.max(...aNext)).toBeLessThanOrEqual(nMoves + 1);
      }
      // A scramble of n moves never needs more than its n moves back.
      for (let i = 0; i < 40; i++) {
        const aShort = randomMoves(1 + (i % 5), rand);
        expect(solveFtoStep(aShort, step, A_FTO_COLOURS[i % 8] as FtoColour).aMoves.length).toBeLessThanOrEqual(aShort.length);
      }
    }
  }, 60_000);
});
