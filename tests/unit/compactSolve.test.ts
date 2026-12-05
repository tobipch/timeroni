import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { solveSchema, type Solve } from "@/lib/db/schema";
import { A_EVENT_IDS } from "@/lib/scramble/events";
import {
  A_SCRAMBLE_TOKENS,
  decodeScramble,
  decodeSolve,
  encodeScramble,
  encodeSolve,
  isCompactSolve,
  packUuid,
  S_NEWLINE_CHAR,
  S_TOKEN_CHARS,
  unpackUuid,
} from "@/lib/sync/compactSolve";
import { sampleSolves } from "./support/syncSamples";

const envelope = (s: Solve) => ({ id: s.id, updatedAt: s.updatedAt, deleted: s.deleted });

const arbSolve: fc.Arbitrary<Solve> = fc
  .record(
    {
      id: fc.uuid({ version: 4 }),
      sessionId: fc.uuid({ version: 4 }),
      timeMs: fc.integer({ min: 0, max: 86_400_000 }),
      penalty: fc.constantFrom("none", "plus2", "dnf"),
      scramble: fc.oneof(
        fc.array(fc.constantFrom(...A_SCRAMBLE_TOKENS), { maxLength: 120 }).chain((a) => fc.constant(a.join(" "))),
        fc.array(fc.constantFrom(...A_SCRAMBLE_TOKENS, "\n"), { minLength: 1, maxLength: 40 }).map((a) => a.join(" ").replace(/ \n /g, "\n")),
        fc.string({ maxLength: 200 }),
        fc.constantFrom("", " ", "R  U", " R", "R ", "(1,0) / (-3,0) /", "UR4+ DR2- ALL1+ y2", "Rw\n\nU"),
      ),
      event: fc.constantFrom(...A_EVENT_IDS),
      phasesMs: fc.array(fc.integer({ min: 0, max: 86_400_000 }), { minLength: 1, maxLength: 10 }),
      comment: fc.string({ maxLength: 500 }),
      roundId: fc.uuid({ version: 4 }),
      scrambleType: fc.constantFrom("pll", "oll", "edges", "zbll"),
      multi: fc.integer({ min: 2, max: 60 }).chain((nAttempted) => fc.record({ solved: fc.integer({ min: 0, max: nAttempted }), attempted: fc.constant(nAttempted) })),
      createdAt: fc.integer({ min: 0, max: 2_000_000_000_000 }),
      updatedAt: fc.integer({ min: 0, max: 2_000_000_000_000 }),
      deleted: fc.boolean(),
    },
    { requiredKeys: ["id", "sessionId", "timeMs", "penalty", "scramble", "event", "createdAt", "updatedAt", "deleted"] },
  )
  .filter((s) => solveSchema.safeParse(s).success);

describe("compact solve format", () => {
  it("token table: one distinct character per token, the line break mark is not one of them", () => {
    expect(new Set(A_SCRAMBLE_TOKENS).size).toBe(A_SCRAMBLE_TOKENS.length);
    expect(new Set(S_TOKEN_CHARS).size).toBe(S_TOKEN_CHARS.length);
    expect(S_TOKEN_CHARS.length).toBeGreaterThanOrEqual(A_SCRAMBLE_TOKENS.length);
    expect(S_TOKEN_CHARS).not.toContain(S_NEWLINE_CHAR);
    expect(S_TOKEN_CHARS).not.toMatch(/["\\]/);
  });

  it("encode / decode is lossless for any valid solve (fast-check)", () => {
    fc.assert(
      fc.property(arbSolve, (solve) => {
        const compact = encodeSolve(solve);
        expect(isCompactSolve(compact)).toBe(true);
        expect(decodeSolve(JSON.parse(JSON.stringify(compact)), envelope(solve))).toEqual(solve);
      }),
      { numRuns: 2000 },
    );
  });

  it("scrambles: tokens one character each, line breaks kept, anything else stays plain", () => {
    const sMega = "R U2 F' Rw 3Uw2 R++ D--\nU'";
    const sCode = encodeScramble(sMega);
    expect(sCode).toHaveLength(9);
    expect(sCode?.[7]).toBe(S_NEWLINE_CHAR);
    expect(decodeScramble(sCode ?? "")).toBe(sMega);
    for (const s of ["R  U", " R", "R ", "R\n\nU", "(1,0) / (-3,0) /", "UR4+ y2"]) expect(encodeScramble(s)).toBeNull();
    fc.assert(fc.property(fc.string(), (s) => {
      const sCode = encodeScramble(s);
      if (sCode !== null) expect(decodeScramble(sCode)).toBe(s);
    }));
  });

  it("uuids pack to 22 characters and back; other strings stay as they are", () => {
    fc.assert(fc.property(fc.uuid(), (s) => {
      const sLower = s.toLowerCase();
      expect(packUuid(sLower)).toHaveLength(22);
      expect(unpackUuid(packUuid(sLower))).toBe(sLower);
    }));
    expect(packUuid("not-a-uuid")).toBe("not-a-uuid");
    expect(unpackUuid("not-a-uuid")).toBe("not-a-uuid");
  });

  it("drops defaults and the envelope: a plain 3x3 solve is a few short fields", () => {
    const [solve] = sampleSolves(1, 7).map((s) => ({ ...s, event: "333" as const, penalty: "none" as const, comment: undefined, phasesMs: undefined, updatedAt: s.createdAt }));
    const plain = { ...solve } as Record<string, unknown>;
    for (const k of Object.keys(plain)) if (plain[k] === undefined) delete plain[k];
    expect(Object.keys(encodeSolve(plain as Solve)).sort()).toEqual(["q", "s", "t"]);
    expect(isCompactSolve(plain)).toBe(false);
  });

  it("every sample solve round-trips", () => {
    for (const solve of sampleSolves(500, 3)) expect(decodeSolve(encodeSolve(solve), envelope(solve))).toEqual(solve);
  });
});
