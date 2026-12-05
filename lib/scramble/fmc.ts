import { applyScramble, solvedCube } from "./bldMemo";

/*
 * FMC solutions (WCA 12a, E2): face turns and outer block (wide) moves count 1, rotations 0 (OBTM); slice
 * moves are not allowed. The check applies scramble and solution to the sticker model of the BLD helper.
 */

export const N_FMC_MAX_MOVES = 80;
const RE_TOKEN = /^(?:([RLUDFB])(w?)|([xyz]))(2'|2|')?$/;

export interface FmcCount {
  nMoves: number;
  /** Tokens that are not allowed (slice moves, lower-case wide moves, typos). */
  aInvalid: string[];
}

/** Moves of a solution in OBTM. Lower-case wide moves (r) are not WCA notation and count as invalid. */
export function countFmcMoves(sSolution: string): FmcCount {
  let nMoves = 0;
  const aInvalid: string[] = [];
  for (const sToken of sSolution.trim().split(/\s+/).filter(Boolean)) {
    const match = RE_TOKEN.exec(sToken);
    if (!match) aInvalid.push(sToken);
    else if (match[1]) nMoves++;
  }
  return { nMoves, aInvalid };
}

/** Does the solution solve the scramble (any orientation at the end)? */
export function solvesScramble(sScramble: string, sSolution: string): boolean {
  if (countFmcMoves(sSolution).aInvalid.length > 0) return false;
  const aStickers = solvedCube();
  if (!applyScramble(aStickers, sScramble) || !applyScramble(aStickers, sSolution)) return false;
  // Solved: on every face all stickers come from the same home face.
  const mFaces = new Map<string, string>();
  for (const sticker of aStickers) {
    const sNow = sticker.normal.join(",");
    const sHome = sticker.home.split("|")[1] ?? "";
    const sSeen = mFaces.get(sNow);
    if (sSeen === undefined) mFaces.set(sNow, sHome);
    else if (sSeen !== sHome) return false;
  }
  return true;
}
