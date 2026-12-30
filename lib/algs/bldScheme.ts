import * as z from "zod/mini";

/*
 * Buffers and letters of the 3BLD sets (Alg Trainer): a synced setting. A 3-cycle can be solved from every
 * buffer in it; it is listed under the first one of the order, so the order decides how the cases are grouped.
 * Only letters that differ from Speffz are stored.
 */

export const A_CORNER_BUFFERS = ["UFR", "UFL", "UBR", "UBL", "RDF", "FDL"] as const;
export const A_EDGE_BUFFERS = ["UF", "UB", "UR", "UL", "FR", "FL", "DF", "DB", "DR", "DL"] as const;
export const N_LETTER_MAX = 2;

const bldTrainerShape = z.object({
  aCorners: z.catch(z.array(z.string().check(z.maxLength(3))).check(z.maxLength(20)), []),
  aEdges: z.catch(z.array(z.string().check(z.maxLength(3))).check(z.maxLength(20)), []),
  /** Sticker ("UFR", "UF") -> letter. */
  mLetters: z.catch(z.record(z.string().check(z.regex(/^[UDLRFB]{2,3}$/)), z.string().check(z.minLength(1), z.maxLength(N_LETTER_MAX))), {}),
});
export const bldTrainerSchema = z.catch(bldTrainerShape, { aCorners: [], aEdges: [], mLetters: {} });
export type BldTrainer = z.infer<typeof bldTrainerShape>;
export const BLD_DEFAULTS: BldTrainer = { aCorners: [], aEdges: [], mLetters: {} };

/** A stored order made complete: unknown and repeated buffers dropped, missing ones at the end. */
export function bufferOrder(aStored: readonly string[], aAll: readonly string[]): string[] {
  return [...new Set([...aStored.filter((s) => aAll.includes(s)), ...aAll])];
}
