/**
 * Linear FMC (Tools, smart cube; user request): the cube is solved straight from the scramble and every
 * turn it reports counts, in the half turn metric. Two quarter turns of one face in the same direction in a
 * row are one half turn; anything else (also a turn taken back) counts on its own.
 */
import * as z from "zod/mini";

/** The solution as moves ("R U2 R'"): quarter turns of the cube, a same-direction pair joined to a half turn. */
export function linearMoves(aQuarterTurns: readonly string[]): string[] {
  const aOut: string[] = [];
  let bLastJoined = true;
  for (const sTurn of aQuarterTurns) {
    const sLast = aOut.at(-1);
    if (!bLastJoined && sLast === sTurn) {
      aOut[aOut.length - 1] = `${sTurn[0] ?? ""}2`;
      bLastJoined = true;
    } else {
      aOut.push(sTurn);
      bLastJoined = false;
    }
  }
  return aOut;
}

const resultSchema = z.object({
  /** null = DNF (given up). */
  nMoves: z.nullable(z.number().check(z.int(), z.nonnegative())),
  nMs: z.number().check(z.nonnegative()),
  sScramble: z.string(),
  sSolution: z.string(),
  nAt: z.number(),
});
export type LinearResult = z.infer<typeof resultSchema>;

const S_KEY = "timeroni.linearFmc.v1";
/** Results kept on the device. */
export const N_RESULTS_KEPT = 100;

/** Stored results, newest first; broken entries are skipped. */
export function parseResults(raw: unknown): LinearResult[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((entry: unknown) => {
    const parsed = resultSchema.safeParse(entry);
    return parsed.success ? [parsed.data] : [];
  });
}

export function loadResults(): LinearResult[] {
  try {
    const s = localStorage.getItem(S_KEY);
    return s ? parseResults(JSON.parse(s)) : [];
  } catch (error: unknown) {
    // Broken JSON or storage blocked: start empty (results are a convenience, kept on this device only).
    console.warn("Linear FMC results", error);
    return [];
  }
}

export function saveResults(aResults: readonly LinearResult[]): void {
  try {
    localStorage.setItem(S_KEY, JSON.stringify(aResults.slice(0, N_RESULTS_KEPT)));
  } catch (error: unknown) {
    console.warn("Linear FMC results", error);
  }
}

/** Fewest moves and the mean of the solved attempts among the last n (null when there are none). */
export function summary(aResults: readonly LinearResult[], nLast = 12): { nBest: number | null; nMean: number | null; nCount: number } {
  const aSolved = aResults.flatMap((r) => (r.nMoves === null ? [] : [r.nMoves]));
  const aRecent = aResults.slice(0, nLast).flatMap((r) => (r.nMoves === null ? [] : [r.nMoves]));
  return {
    nBest: aSolved.length > 0 ? Math.min(...aSolved) : null,
    nMean: aRecent.length > 0 ? Math.round((aRecent.reduce((a, b) => a + b, 0) / aRecent.length) * 100) / 100 : null,
    nCount: aResults.length,
  };
}
