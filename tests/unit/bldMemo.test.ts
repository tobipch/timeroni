import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { applyScramble, bldMemo, pairUp, solvedCube } from "@/lib/scramble/bldMemo";

const A_MOVES = ["R", "L", "U", "D", "F", "B"].flatMap((f) => [f, `${f}'`, `${f}2`]);

describe("BLD memo (Speffz, buffers UF / UFR)", () => {
  it("a solved cube needs no letters; rotations alone change nothing", () => {
    expect(bldMemo("")).toEqual({ aEdges: [], aCorners: [], bParity: false });
    expect(bldMemo("x y2 z'")).toEqual({ aEdges: [], aCorners: [], bParity: false });
  });

  it("hand-checked cases", () => {
    // M2 U2 M2 U2 swaps UF<->UB and DF<->DB: from buffer UF the target is A (UB), then the DF/DB swap.
    expect(bldMemo("M2 U2 M2 U2")?.aEdges).toEqual(["A", "U", "W", "U"]);
    // U: buffer UF holds the UR piece -> B; UR holds UB -> A; UB holds UL -> D; back to the buffer.
    expect(bldMemo("U")?.aEdges).toEqual(["B", "A", "D"]);
    expect(bldMemo("U")?.aCorners).toEqual(["B", "A", "D"]);
    expect(bldMemo("U")?.bParity).toBe(true);
    // A wide move moves the centers: read after turning them home (Rw = R + M'... = L x).
    expect(bldMemo("Rw")).toEqual(bldMemo("L"));
  });

  it("edge and corner targets always have the same parity", () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom(...A_MOVES), { maxLength: 30 }), (aMoves) => {
        const memo = bldMemo(aMoves.join(" "));
        expect(memo).not.toBeNull();
        expect((memo?.aEdges.length ?? 0) % 2).toBe((memo?.aCorners.length ?? 0) % 2);
      }),
      { numRuns: 500 },
    );
  });

  it("unknown notation gives no memo; pairs read like a memo", () => {
    expect(bldMemo("(1,0) /")).toBeNull();
    expect(applyScramble(solvedCube(), "Q")).toBe(false);
    expect(pairUp(["A", "J", "C", "W", "R"])).toBe("AJ CW R");
  });
});
