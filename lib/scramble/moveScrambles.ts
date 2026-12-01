/**
 * Move-subset scrambles (user picks): scrambles that use only the moves of a subset. These are random-move
 * scrambles inside the subset (a random-state solver per subset would be a project of its own): long
 * enough to mix well, never the same face twice in a row, and never three turns on one axis in a row
 * (U D U is just U2 D).
 */
export const A_MOVE_SUBSETS = ["2gen", "domino", "half", "lsemu", "rruu"] as const;
export type MoveSubsetId = (typeof A_MOVE_SUBSETS)[number];

interface MoveSet {
  /** Face, its axis and the allowed suffixes. */
  aMoves: readonly { sFace: string; nAxis: number; aSuffixes: readonly string[] }[];
  nLength: number;
}

const Q = ["", "'", "2"] as const;
const H = ["2"] as const;

const M_MOVE_SETS: Record<MoveSubsetId, MoveSet> = {
  "2gen": { aMoves: [{ sFace: "R", nAxis: 0, aSuffixes: Q }, { sFace: "U", nAxis: 1, aSuffixes: Q }], nLength: 25 },
  domino: {
    aMoves: [
      { sFace: "U", nAxis: 1, aSuffixes: Q },
      { sFace: "D", nAxis: 1, aSuffixes: Q },
      { sFace: "R", nAxis: 0, aSuffixes: H },
      { sFace: "L", nAxis: 0, aSuffixes: H },
      { sFace: "F", nAxis: 2, aSuffixes: H },
      { sFace: "B", nAxis: 2, aSuffixes: H },
    ],
    nLength: 30,
  },
  half: {
    aMoves: ["U", "D", "R", "L", "F", "B"].map((sFace, i) => ({ sFace, nAxis: Math.floor(i / 2) === 0 ? 1 : Math.floor(i / 2) === 1 ? 0 : 2, aSuffixes: H })),
    nLength: 25,
  },
  lsemu: { aMoves: [{ sFace: "M", nAxis: 0, aSuffixes: Q }, { sFace: "U", nAxis: 1, aSuffixes: Q }], nLength: 20 },
  // 4x4x4: r and u are wide moves (Rw, Uw), as cubing.js and csTimer read them.
  rruu: {
    aMoves: [
      { sFace: "R", nAxis: 0, aSuffixes: Q },
      { sFace: "r", nAxis: 0, aSuffixes: Q },
      { sFace: "U", nAxis: 1, aSuffixes: Q },
      { sFace: "u", nAxis: 1, aSuffixes: Q },
    ],
    nLength: 40,
  },
};

export function moveSubsetScramble(sId: MoveSubsetId, rand: () => number = Math.random): string {
  const set = M_MOVE_SETS[sId];
  const aOut: string[] = [];
  let sLastFace = "";
  let nLastAxis = -1;
  let nAxisRun = 0;
  while (aOut.length < set.nLength) {
    const move = set.aMoves[Math.floor(rand() * set.aMoves.length)] as MoveSet["aMoves"][number];
    if (move.sFace === sLastFace) continue;
    if (move.nAxis === nLastAxis && nAxisRun >= 2) continue;
    nAxisRun = move.nAxis === nLastAxis ? nAxisRun + 1 : 1;
    nLastAxis = move.nAxis;
    sLastFace = move.sFace;
    aOut.push(move.sFace + (move.aSuffixes[Math.floor(rand() * move.aSuffixes.length)] as string));
  }
  return aOut.join(" ");
}
