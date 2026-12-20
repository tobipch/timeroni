import type { EventId } from "./events";
import { A_MOVE_SUBSETS, type MoveSubsetId } from "./moveScrambles";
import { A_PYRAMINX_TYPES, type PyraminxTypeId } from "./pyraminx";
import { A_SKEWB_TYPES, type SkewbTypeId } from "./skewb";
import { A_SQUARE1_TYPES, type Square1TypeId } from "./square1";
import { A_MEGAMINX_TYPES, type MegaminxTypeId } from "./megaminx";
import { A_FTO_TYPES, type FtoTypeId } from "./fto";
import { A_4X4_LL_TYPES, type BigCubeTypeId } from "./bigCube";
import { A_BIG_METHOD_TYPES, type BigMethodTypeId } from "./bigCubeMethods";
import { bldSpecSchema, type BldSpec } from "./bldScrambles";
import { A_2X2_SUBSETS, M_SUBSETS, type Subset2x2Id, type SubsetId } from "./subsets";
import { A_RELAY_TYPES, isRelayType, relayLabels, S_DEFAULT_RELAY, type RelayGroup, type RelayTypeId } from "./relay";
import { defaultStepSpec, M_STEP_TYPE_IDS, parsePuzzleSpec, stepPuzzleOfType, type StepPuzzle, type StepPuzzleSpec, type StepSpec, type StepTypeId } from "./stepSpec";

/**
 * Scramble types besides the WCA random state (user picks from csTimer's list; own code). A session
 * stores one (Session.scrambleType, none = WCA); every solve stores the type its scramble had.
 */
export interface ScrambleType {
  id: SubsetId | Subset2x2Id | EasyId | MoveSubsetId | "2gll" | PyraminxTypeId | SkewbTypeId | Square1TypeId | MegaminxTypeId | FtoTypeId | BigCubeTypeId | BigMethodTypeId | RelayTypeId | StepTypeId | "bldspec";
  name: string;
  group: "3x3x3" | "BLD" | "CFOP" | "Roux" | "Subsets" | "2x2x2" | "Pyraminx" | "Skewb" | "Square-1" | "Megaminx" | "4x4x4" | "FTO" | "Yau" | "Redux" | "Hoya" | RelayGroup | "Step trainer";
  sNote?: string;
}

/** "X moves to a step" (lib/scramble/stepSpec.ts); the step, colours and counts are set in its sheet. */
const stepType = (puzzle: StepPuzzle, name: string, sNote: string): ScrambleType => ({ id: M_STEP_TYPE_IDS[puzzle], name, group: "Step trainer", sNote });

const A_3X3_TYPES: readonly ScrambleType[] = [
  { id: "edges", name: "Edges only", group: "3x3x3" },
  { id: "corners", name: "Corners only", group: "3x3x3" },
  { id: "bldspec", name: "BLD helper", group: "BLD", sNote: "your buffer, fixed pieces, targets, parity" },
  { id: "pll", name: "PLL", group: "CFOP" },
  { id: "oll", name: "OLL", group: "CFOP" },
  { id: "ll", name: "Last layer", group: "CFOP" },
  { id: "lsll", name: "Last slot + last layer", group: "CFOP", sNote: "LSLL" },
  { id: "zbll", name: "ZBLL", group: "CFOP" },
  { id: "coll", name: "COLL", group: "CFOP" },
  { id: "zbls", name: "ZBLS", group: "CFOP" },
  { id: "f2l", name: "Cross solved", group: "CFOP", sNote: "F2L practice" },
  { id: "easyc", name: "Easy cross", group: "CFOP", sNote: "cross in at most 4 moves" },
  { id: "easyxc", name: "Easy xcross", group: "CFOP", sNote: "cross + front right pair in at most 5" },
  { id: "2gll", name: "2GLL", group: "CFOP", sNote: "last layer with R and U" },
  { id: "sbrx", name: "2nd block", group: "Roux" },
  { id: "cmll", name: "CMLL", group: "Roux" },
  { id: "lse", name: "LSE", group: "Roux" },
  { id: "lsemu", name: "LSE <M, U>", group: "Roux", sNote: "random moves" },
  { id: "2gen", name: "2-gen <R, U>", group: "Subsets", sNote: "random moves" },
  { id: "domino", name: "Domino <U, D, R2, L2, F2, B2>", group: "Subsets", sNote: "random moves" },
  { id: "half", name: "Half turns only", group: "Subsets", sNote: "random moves" },
  stepType("333", "X moves to cross", "cross in a chosen number of moves"),
];

const A_2X2_TYPES: readonly ScrambleType[] = [
  { id: "o222", name: "Optimal", group: "2x2x2", sNote: "shortest scramble for a random state" },
  { id: "eg", name: "EG", group: "2x2x2", sNote: "CLL, EG1 and EG2" },
  { id: "cll", name: "CLL", group: "2x2x2" },
  { id: "eg1", name: "EG1", group: "2x2x2", sNote: "bottom adjacent swap" },
  { id: "eg2", name: "EG2", group: "2x2x2", sNote: "bottom diagonal swap" },
  { id: "tcll", name: "TCLL", group: "2x2x2", sNote: "TCLL+ and TCLL-" },
  { id: "tcllp", name: "TCLL+", group: "2x2x2", sNote: "corner twisted clockwise" },
  { id: "tclln", name: "TCLL-", group: "2x2x2", sNote: "corner twisted counter-clockwise" },
  { id: "ls222", name: "LS", group: "2x2x2", sNote: "last slot" },
  stepType("222", "X moves to layer", "CLL, EG1, EG2 or TCLL layer"),
];

const A_PYRAMINX_SCRAMBLE_TYPES: readonly ScrambleType[] = [
  { id: "l4e", name: "L4E", group: "Pyraminx", sNote: "centers and a V of two bottom edges solved" },
  { id: "pyrtop", name: "Top first", group: "Pyraminx", sNote: "top center with its three edges solved" },
  { id: "4tips", name: "4 tips", group: "Pyraminx", sNote: "random state, every tip twisted" },
  { id: "pyrnb", name: "No bar", group: "Pyraminx", sNote: "no edge attached to a center" },
  stepType("pyram", "X moves to V", "three centers and two edges"),
];

const A_SKEWB_SCRAMBLE_TYPES: readonly ScrambleType[] = [
  { id: "skbnb", name: "No bar", group: "Skewb", sNote: "no corner sticker matches its center" },
  { id: "skbll", name: "Last layer", group: "Skewb", sNote: "bottom layer solved" },
  stepType("skewb", "X moves to layer", "layer or EG2 layer (face)"),
];

const A_SQUARE1_SCRAMBLE_TYPES: readonly ScrambleType[] = [
  { id: "sq1csp", name: "CSP", group: "Square-1", sNote: "every shape equally often" },
  { id: "sq1pll", name: "PLL", group: "Square-1", sNote: "cube shape, top layer permuted" },
];

const A_MEGAMINX_SCRAMBLE_TYPES: readonly ScrambleType[] = [
  { id: "mgmpll", name: "PLL", group: "Megaminx", sNote: "last layer permuted, nothing twisted" },
  { id: "mgmll", name: "Last layer", group: "Megaminx" },
  { id: "mgmlsll", name: "Last slot + last layer", group: "Megaminx", sNote: "LSLL" },
  { id: "mgms2l", name: "S2L", group: "Megaminx", sNote: "D face and its five pairs solved" },
];

const A_FTO_SCRAMBLE_TYPES: readonly ScrambleType[] = [
  { id: "ftol3t", name: "L3T", group: "FTO", sNote: "last three triangles" },
  { id: "ftol4t", name: "L4T", group: "FTO", sNote: "last four triangles" },
  { id: "ftoedge", name: "Edges only", group: "FTO" },
  { id: "ftocent", name: "Centers only", group: "FTO" },
  { id: "ftocorn", name: "Corners only", group: "FTO" },
];

const A_4X4_TYPES: readonly ScrambleType[] = [
  { id: "444ll", name: "Last layer", group: "4x4x4", sNote: "3x3 last layer plus OLL / PLL parity" },
  { id: "444ell", name: "ELL", group: "4x4x4", sNote: "last-layer edges, parity included" },
  { id: "rruu", name: "<R, r, U, u>", group: "4x4x4", sNote: "random moves" },
  stepType("444", "X moves to F2C", "first two centers"),
];

/** 5x5x5 to 7x7x7 by method (user request; random moves that keep the step's pieces, lib/scramble/bigCubeMethods.ts). */
const A_BIG_CUBE_TYPES: readonly ScrambleType[] = [
  { id: "yaul8e", name: "Yau L8E", group: "Yau", sNote: "last 8 edges: centers and white cross solved (cross on top)" },
  { id: "yaucross", name: "Yau cross edges", group: "Yau", sNote: "white and yellow centers solved" },
  { id: "redges", name: "Redux edges", group: "Redux", sNote: "all centers solved" },
  { id: "hoyacross", name: "Hoya cross edges", group: "Hoya", sNote: "white, orange, red and blue centers solved" },
];

/** Relays (lib/scramble/relay.ts); the cube relays list their puzzles as the note. */
const A_RELAY_SCRAMBLE_TYPES: readonly ScrambleType[] = A_RELAY_TYPES.map((t) => ({
  id: t.id,
  name: t.name,
  group: t.group,
  ...("sNote" in t ? { sNote: t.sNote } : t.group === "Cubes" ? { sNote: relayLabels(t.aParts).join(", ") } : {}),
}));

const A_SCRAMBLE_TYPES: readonly ScrambleType[] = [
  ...A_3X3_TYPES,
  ...A_2X2_TYPES,
  ...A_PYRAMINX_SCRAMBLE_TYPES,
  ...A_SKEWB_SCRAMBLE_TYPES,
  ...A_SQUARE1_SCRAMBLE_TYPES,
  ...A_MEGAMINX_SCRAMBLE_TYPES,
  ...A_4X4_TYPES,
  ...A_FTO_SCRAMBLE_TYPES,
  ...A_BIG_CUBE_TYPES,
  ...A_RELAY_SCRAMBLE_TYPES,
];

/** The 3x3x3 types apply to every 3x3x3 event (3x3, OH, BLD, FMC), the 2x2x2 types to 2x2. */
const A_3X3_EVENTS: readonly EventId[] = ["333", "333oh", "333bf", "333fm"];

export function scrambleTypesFor(event: EventId): readonly ScrambleType[] {
  if (A_3X3_EVENTS.includes(event)) return A_3X3_TYPES;
  if (event === "222") return A_2X2_TYPES;
  if (event === "pyram") return A_PYRAMINX_SCRAMBLE_TYPES;
  if (event === "skewb") return A_SKEWB_SCRAMBLE_TYPES;
  if (event === "sq1") return A_SQUARE1_SCRAMBLE_TYPES;
  if (event === "minx") return A_MEGAMINX_SCRAMBLE_TYPES;
  if (event === "444") return A_4X4_TYPES;
  if (event === "fto") return A_FTO_SCRAMBLE_TYPES;
  if (event === "555" || event === "666" || event === "777") return A_BIG_CUBE_TYPES;
  if (event === "relay") return A_RELAY_SCRAMBLE_TYPES;
  return [];
}

export function getScrambleType(sId: string | undefined): ScrambleType | null {
  return A_SCRAMBLE_TYPES.find((t) => t.id === sId) ?? null;
}

/**
 * The type a session really uses: only a known type of its event counts (others fall back to WCA).
 * A relay has no WCA scramble: it falls back to 2-4.
 */
export function effectiveScrambleType(event: EventId, sType: string | undefined): ScrambleType | null {
  const type = getScrambleType(sType);
  if (type && scrambleTypesFor(event).includes(type)) return type;
  return event === "relay" ? getScrambleType(S_DEFAULT_RELAY) : null;
}

/**
 * Key of the scramble queue: "333" (WCA) or "333:pll". The BLD helper carries its conditions as a third
 * part ("333bf:bldspec:<json>"), so changing them refills the queue.
 */
export function scrambleKey(event: EventId, sType: string | undefined, bldSpec?: BldSpec, stepSpec?: StepSpec): string {
  const type = effectiveScrambleType(event, sType);
  if (type?.id === "bldspec") return `${event}:bldspec:${encodeURIComponent(JSON.stringify(bldSpec ?? bldSpecSchema.parse({})))}`;
  const stepPuzzle = stepPuzzleOfType(type?.id);
  if (type && stepPuzzle) return `${event}:${type.id}:${encodeURIComponent(JSON.stringify((stepSpec ?? defaultStepSpec)[stepPuzzle]))}`;
  return type ? `${event}:${type.id}` : event;
}

/** Easy cross / xcross: the cross (+ pair) placed by at most this many random turns (see easyCrossState). */
const A_EASY_TYPES = ["easyc", "easyxc"] as const;
type EasyId = (typeof A_EASY_TYPES)[number];

export type ParsedType =
  | { kind: "3x3x3"; id: SubsetId }
  | { kind: "2x2x2"; id: Subset2x2Id }
  | { kind: "easy"; id: EasyId }
  | { kind: "moves"; id: MoveSubsetId }
  | { kind: "2gll"; id: "2gll" }
  | { kind: "pyraminx"; id: PyraminxTypeId }
  | { kind: "skewb"; id: SkewbTypeId }
  | { kind: "square1"; id: Square1TypeId }
  | { kind: "megaminx"; id: MegaminxTypeId }
  | { kind: "fto"; id: FtoTypeId }
  | { kind: "bigll"; id: BigCubeTypeId }
  | { kind: "bigmethod"; id: BigMethodTypeId }
  | { kind: "bld"; id: "bldspec"; spec: BldSpec }
  | { kind: "relay"; id: RelayTypeId }
  | { kind: "steps"; id: StepTypeId; puzzle: StepPuzzle; spec: StepPuzzleSpec };

export function parseScrambleKey(sKey: string): { sEvent: string; sType: ScrambleType["id"] | null; type: ParsedType | null } {
  const [sEvent = "", sType, sExtra] = sKey.split(":");
  if (sEvent === "relay") {
    const id = isRelayType(sType) ? sType : S_DEFAULT_RELAY;
    return { sEvent, sType: id, type: { kind: "relay", id } };
  }
  const stepPuzzle = stepPuzzleOfType(sType);
  if (stepPuzzle) {
    let raw: unknown = undefined;
    try {
      raw = JSON.parse(decodeURIComponent(sExtra ?? ""));
    } catch {
      // A broken key (cannot come from scrambleKey) falls back to the default choices.
      raw = undefined;
    }
    const id = M_STEP_TYPE_IDS[stepPuzzle];
    return { sEvent, sType: id, type: { kind: "steps", id, puzzle: stepPuzzle, spec: parsePuzzleSpec(stepPuzzle, raw) } };
  }
  if (sType === "bldspec") {
    let raw: unknown = undefined;
    try {
      raw = JSON.parse(decodeURIComponent(sExtra ?? ""));
    } catch {
      // A broken key (cannot come from scrambleKey) falls back to the default conditions.
      raw = undefined;
    }
    return { sEvent, sType, type: { kind: "bld", id: "bldspec", spec: bldSpecSchema.parse(raw) } };
  }
  if (sType !== undefined && (A_PYRAMINX_TYPES as readonly string[]).includes(sType)) return { sEvent, sType: sType as PyraminxTypeId, type: { kind: "pyraminx", id: sType as PyraminxTypeId } };
  if (sType !== undefined && (A_SKEWB_TYPES as readonly string[]).includes(sType)) return { sEvent, sType: sType as SkewbTypeId, type: { kind: "skewb", id: sType as SkewbTypeId } };
  if (sType !== undefined && (A_SQUARE1_TYPES as readonly string[]).includes(sType)) return { sEvent, sType: sType as Square1TypeId, type: { kind: "square1", id: sType as Square1TypeId } };
  if (sType !== undefined && (A_MEGAMINX_TYPES as readonly string[]).includes(sType)) return { sEvent, sType: sType as MegaminxTypeId, type: { kind: "megaminx", id: sType as MegaminxTypeId } };
  if (sType !== undefined && (A_FTO_TYPES as readonly string[]).includes(sType)) return { sEvent, sType: sType as FtoTypeId, type: { kind: "fto", id: sType as FtoTypeId } };
  if (sType !== undefined && (A_4X4_LL_TYPES as readonly string[]).includes(sType)) return { sEvent, sType: sType as BigCubeTypeId, type: { kind: "bigll", id: sType as BigCubeTypeId } };
  if (sType !== undefined && (A_BIG_METHOD_TYPES as readonly string[]).includes(sType)) return { sEvent, sType: sType as BigMethodTypeId, type: { kind: "bigmethod", id: sType as BigMethodTypeId } };
  if (sType === "2gll") return { sEvent, sType, type: { kind: "2gll", id: "2gll" } };
  if (sType !== undefined && (A_MOVE_SUBSETS as readonly string[]).includes(sType)) return { sEvent, sType: sType as MoveSubsetId, type: { kind: "moves", id: sType as MoveSubsetId } };
  if (sType !== undefined && (A_EASY_TYPES as readonly string[]).includes(sType)) return { sEvent, sType: sType as EasyId, type: { kind: "easy", id: sType as EasyId } };
  if (sType !== undefined && sType in M_SUBSETS) return { sEvent, sType: sType as SubsetId, type: { kind: "3x3x3", id: sType as SubsetId } };
  if (sType !== undefined && (A_2X2_SUBSETS as readonly string[]).includes(sType)) {
    return { sEvent, sType: sType as Subset2x2Id, type: { kind: "2x2x2", id: sType as Subset2x2Id } };
  }
  return { sEvent, sType: null, type: null };
}
