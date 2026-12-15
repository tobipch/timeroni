/**
 * Rubik's Clock: own random-state scrambles in the current WCA order (user request with a CubeTime
 * screenshot) and the state behind the scramble image.
 *
 * Notation: a move names the pins that are up (UR / DR / DL / UL one pin; U, R, D, L two; ALL four) and turns
 * the front dials joined by them n hours clockwise ("3+") or counter-clockwise ("3-"). A raised pin joins
 * the four dials around it. The corner dials are one gear with the back's corners, so a corner turned n on
 * one side turns -n on the other (seen from that side). "y2" turns the clock over: later moves act on the
 * back. Pin names after the last move ("UR DL", no amount) are the pins left up on the side then facing
 * the solver. The image shows that side on the left and the other one (the starting front) on the right, as
 * CubeTime / TNoodle do (checked dial by dial against the user's CubeTime screenshot).
 * Every hour of every move is independent and uniform, so the scramble is a random state (as TNoodle does).
 */

/** Dials row by row as seen from that side: UL U UR / L C R / DL D DR. */
export type ClockDials = number[];
export interface ClockState {
  /** Dials, 0-11 hours (0 = 12 o'clock), each side seen from its own face: the side facing the solver after
   * the scramble (after "y2" the starting back), and the other one. */
  aFront: ClockDials;
  aBack: ClockDials;
  /** Pins up on the facing side: UL, UR, DL, DR. The other side's pins are the opposite. */
  aPinsUp: [boolean, boolean, boolean, boolean];
}

const A_PIN_NAMES = ["UL", "UR", "DL", "DR"] as const;
/** Dials around each pin (UL UR DL DR). */
const A_PIN_DIALS = [
  [0, 1, 3, 4],
  [1, 2, 4, 5],
  [3, 4, 6, 7],
  [4, 5, 7, 8],
] as const;
const M_MOVE_PINS: Record<string, readonly number[]> = {
  UL: [0],
  UR: [1],
  DL: [2],
  DR: [3],
  U: [0, 1],
  D: [2, 3],
  L: [0, 2],
  R: [1, 3],
  ALL: [0, 1, 2, 3],
};
const A_CORNERS = [0, 2, 6, 8];
/** The same corner gear seen from the other side (left and right swap). */
const mirror = (nDial: number) => nDial - (nDial % 3) + (2 - (nDial % 3));
const RE_MOVE = /^(UR|DR|DL|UL|U|R|D|L|ALL)(\d)([+-])$/;

/** WCA order: four single pins, four pairs, all; turn over; four pairs, all. */
const A_ORDER = ["UR", "DR", "DL", "UL", "U", "R", "D", "L", "ALL", "y2", "U", "R", "D", "L", "ALL"] as const;

export function randomClockScramble(rand: () => number = Math.random): string {
  const aParts: string[] = A_ORDER.map((sMove) => {
    if (sMove === "y2") return sMove;
    const nHours = Math.floor(rand() * 12);
    return nHours <= 6 ? `${sMove}${nHours}+` : `${sMove}${12 - nHours}-`;
  });
  for (const sPin of ["UR", "DR", "DL", "UL"]) if (rand() < 0.5) aParts.push(sPin);
  return aParts.join(" ");
}

/** State after a scramble; any move order works (older scrambles list the pairs first). Throws on other tokens. */
export function clockState(sScramble: string): ClockState {
  const aSides: [ClockDials, ClockDials] = [new Array<number>(9).fill(0), new Array<number>(9).fill(0)];
  const aPinsUp: [boolean, boolean, boolean, boolean] = [false, false, false, false];
  let nSide = 0;
  for (const sToken of sScramble.trim().split(/\s+/).filter(Boolean)) {
    if (sToken === "y2") {
      nSide = 1 - nSide;
      continue;
    }
    const nPin = A_PIN_NAMES.indexOf(sToken as (typeof A_PIN_NAMES)[number]);
    if (nPin >= 0) {
      aPinsUp[nPin] = true;
      continue;
    }
    const match = RE_MOVE.exec(sToken);
    if (!match) throw new Error(`Not a clock move: ${sToken}`);
    const nHours = Number(match[2]) * (match[3] === "+" ? 1 : -1);
    const aDials = new Set((M_MOVE_PINS[match[1] as string] as readonly number[]).flatMap((nP) => A_PIN_DIALS[nP] as readonly number[]));
    const aThis = aSides[nSide] as ClockDials;
    const aOther = aSides[1 - nSide] as ClockDials;
    for (const nDial of aDials) {
      aThis[nDial] = ((aThis[nDial] as number) + nHours + 12) % 12;
      if (A_CORNERS.includes(nDial)) aOther[mirror(nDial)] = ((aOther[mirror(nDial)] as number) - nHours + 12) % 12;
    }
  }
  return { aFront: aSides[nSide] as ClockDials, aBack: aSides[1 - nSide] as ClockDials, aPinsUp };
}
