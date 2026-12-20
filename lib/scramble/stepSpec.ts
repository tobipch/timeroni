import * as z from "zod/mini";

/*
 * "X moves to a step" (user request 2026-12-20): scrambles whose step (cross, 2x2 layer, 4x4 first two
 * centers, Pyraminx V, Skewb layer) needs exactly one of the chosen move counts, optimally. The choices are
 * a global setting per puzzle (synced), like the BLD helper's conditions; the queue key carries them.
 */

export type StepPuzzle = "333" | "222" | "444" | "pyram" | "skewb";
export type StepColours = "one" | "pair" | "cn";

interface StepOptions {
  aSteps: readonly { id: string; sName: string; sNote?: string }[];
  /** Several steps at once: the scramble's best of them counts. */
  bMultiStep: boolean;
  aColours: readonly { id: StepColours; sName: string }[];
  /** What a move is (shown in the sheet). */
  sMetric: string;
}

export const M_STEP_OPTIONS: Record<StepPuzzle, StepOptions> = {
  "333": {
    aSteps: [{ id: "cross", sName: "Cross" }],
    bMultiStep: false,
    aColours: [
      { id: "one", sName: "White" },
      { id: "pair", sName: "White or yellow" },
      { id: "cn", sName: "Any colour" },
    ],
    sMetric: "face turns",
  },
  "222": {
    aSteps: [
      { id: "cll", sName: "CLL layer", sNote: "solved layer" },
      { id: "eg1", sName: "EG1 layer", sNote: "adjacent swap" },
      { id: "eg2", sName: "EG2 layer", sNote: "diagonal swap" },
      { id: "tcll", sName: "TCLL layer", sNote: "one twisted corner" },
    ],
    bMultiStep: true,
    aColours: [
      { id: "one", sName: "White" },
      { id: "pair", sName: "White or yellow" },
      { id: "cn", sName: "Any colour" },
    ],
    sMetric: "face turns",
  },
  "444": {
    aSteps: [{ id: "f2c", sName: "First two centers", sNote: "opposite colours" }],
    bMultiStep: false,
    aColours: [
      { id: "pair", sName: "White and yellow" },
      { id: "cn", sName: "Any pair" },
    ],
    sMetric: "outer and wide turns",
  },
  pyram: {
    aSteps: [{ id: "v", sName: "V", sNote: "3 centers and 2 edges" }],
    bMultiStep: false,
    aColours: [
      { id: "one", sName: "Yellow (bottom)" },
      { id: "cn", sName: "Any face" },
    ],
    sMetric: "turns, tips not counted",
  },
  skewb: {
    aSteps: [
      { id: "layer", sName: "Layer" },
      { id: "face", sName: "EG2 layer", sNote: "face only" },
    ],
    bMultiStep: true,
    aColours: [
      { id: "one", sName: "White" },
      { id: "pair", sName: "White or yellow" },
      { id: "cn", sName: "Any colour" },
    ],
    sMetric: "turns",
  },
};

/**
 * 2x2 top counts per set of kinds (key: sorted ids): [one colour or white / yellow, any colour]. The first is
 * the longest layer of the distance tables; the second what the sampling finds every time (measured).
 */
const M_LAYER_MAX: Record<string, readonly [number, number]> = {
  cll: [7, 6],
  eg1: [7, 5],
  eg2: [7, 6],
  tcll: [6, 5],
  "cll,eg1": [6, 5],
  "cll,eg2": [7, 5],
  "eg1,eg2": [6, 5],
  "cll,tcll": [6, 5],
  "eg1,tcll": [6, 4],
  "cll,eg1,eg2": [5, 5],
};

/**
 * The largest move count offered: what exists and is found in good time (tests try every top count).
 * Any colour: the best of all colours is rarely long, so the top counts are left out.
 */
export function stepMaxMoves(puzzle: StepPuzzle, aSteps: readonly string[], colours: StepColours): number {
  if (puzzle === "333") return colours === "one" ? 8 : 7;
  if (puzzle === "222") {
    const [nMax, nAny] = M_LAYER_MAX[[...aSteps].sort().join(",")] ?? [5, 4];
    return colours === "cn" ? nAny : nMax;
  }
  if (puzzle === "444") return colours === "cn" ? 6 : 7;
  if (puzzle === "pyram") return 7;
  return aSteps.includes("face") || colours === "cn" ? 6 : 7;
}

const puzzleSpecSchema = z.object({
  aSteps: z.array(z.string().check(z.maxLength(8))).check(z.maxLength(4)),
  colours: z.enum(["one", "pair", "cn"]),
  aMoves: z.array(z.number().check(z.int(), z.gte(1), z.lte(12))).check(z.maxLength(12)),
});
export type StepPuzzleSpec = z.infer<typeof puzzleSpecSchema>;

const M_DEFAULTS: Record<StepPuzzle, StepPuzzleSpec> = {
  "333": { aSteps: ["cross"], colours: "one", aMoves: [4] },
  "222": { aSteps: ["cll"], colours: "one", aMoves: [3] },
  "444": { aSteps: ["f2c"], colours: "pair", aMoves: [4] },
  pyram: { aSteps: ["v"], colours: "one", aMoves: [3] },
  skewb: { aSteps: ["layer"], colours: "one", aMoves: [3] },
};

/** A spec as the puzzle allows it: known steps (at least one), an offered colour choice, counts in range. */
export function normalizeStepSpec(puzzle: StepPuzzle, spec: StepPuzzleSpec): StepPuzzleSpec {
  const options = M_STEP_OPTIONS[puzzle];
  const fallback = M_DEFAULTS[puzzle];
  const aKnown = options.aSteps.map((s) => s.id);
  let aSteps = [...new Set(spec.aSteps.filter((s) => aKnown.includes(s)))];
  if (!options.bMultiStep) aSteps = aSteps.slice(0, 1);
  if (aSteps.length === 0) aSteps = fallback.aSteps;
  const colours = options.aColours.some((c) => c.id === spec.colours) ? spec.colours : fallback.colours;
  const nMax = stepMaxMoves(puzzle, aSteps, colours);
  let aMoves = [...new Set(spec.aMoves.filter((n) => n <= nMax))].sort((a, b) => a - b);
  if (aMoves.length === 0) aMoves = [Math.min(nMax, ...fallback.aMoves)];
  return { aSteps, colours, aMoves };
}

const withDefault = (puzzle: StepPuzzle) => z.catch(z.pipe(puzzleSpecSchema, z.transform((s) => normalizeStepSpec(puzzle, s))), M_DEFAULTS[puzzle]);

export const stepSpecSchema = z.catch(
  z.object({
    "333": withDefault("333"),
    "222": withDefault("222"),
    "444": withDefault("444"),
    pyram: withDefault("pyram"),
    skewb: withDefault("skewb"),
  }),
  M_DEFAULTS,
);
export type StepSpec = z.infer<typeof stepSpecSchema>;
export const defaultStepSpec: StepSpec = M_DEFAULTS;

/** Puzzle-spec parsing for queue keys (anything broken falls back to the defaults). */
export const parsePuzzleSpec = (puzzle: StepPuzzle, raw: unknown): StepPuzzleSpec => withDefault(puzzle).parse(raw);

/** The step scramble type of each puzzle (lib/scramble/scrambleTypes.ts). */
export const M_STEP_TYPE_IDS = { "333": "steps333", "222": "steps222", "444": "steps444", pyram: "stepspyr", skewb: "stepsskb" } as const satisfies Record<StepPuzzle, string>;
export type StepTypeId = (typeof M_STEP_TYPE_IDS)[StepPuzzle];

export function stepPuzzleOfType(sId: string | undefined): StepPuzzle | null {
  const entry = Object.entries(M_STEP_TYPE_IDS).find(([, s]) => s === sId);
  return entry ? (entry[0] as StepPuzzle) : null;
}

/** One line for the sheet / notes: "Cross, white, 4 or 5 moves". */
export function describeStepSpec(puzzle: StepPuzzle, spec: StepPuzzleSpec): string {
  const options = M_STEP_OPTIONS[puzzle];
  const sSteps = spec.aSteps.map((id) => options.aSteps.find((s) => s.id === id)?.sName ?? id).join(" or ");
  const sColour = (options.aColours.find((c) => c.id === spec.colours)?.sName ?? "").toLowerCase();
  const aMoves = spec.aMoves.map(String);
  const sMoves = aMoves.length > 1 ? `${aMoves.slice(0, -1).join(", ")} or ${aMoves.at(-1)}` : (aMoves[0] ?? "");
  return `${sSteps}, ${sColour}, ${sMoves} move${spec.aMoves.length === 1 && spec.aMoves[0] === 1 ? "" : "s"}`;
}
