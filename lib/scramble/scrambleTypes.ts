import type { EventId } from "./events";
import { M_SUBSETS, type SubsetId } from "./subsets";

/**
 * Scramble types besides the WCA random state (user picks from csTimer's list; own code). A session
 * stores one (Session.scrambleType, none = WCA); every solve stores the type its scramble had.
 */
export interface ScrambleType {
  id: SubsetId;
  name: string;
  group: "3x3x3" | "CFOP" | "Roux";
  sNote?: string;
}

export const A_SCRAMBLE_TYPES: readonly ScrambleType[] = [
  { id: "edges", name: "Edges only", group: "3x3x3" },
  { id: "corners", name: "Corners only", group: "3x3x3" },
  { id: "pll", name: "PLL", group: "CFOP" },
  { id: "oll", name: "OLL", group: "CFOP" },
  { id: "ll", name: "Last layer", group: "CFOP" },
  { id: "lsll", name: "Last slot + last layer", group: "CFOP", sNote: "LSLL" },
  { id: "zbll", name: "ZBLL", group: "CFOP" },
  { id: "coll", name: "COLL", group: "CFOP" },
  { id: "zbls", name: "ZBLS", group: "CFOP" },
  { id: "f2l", name: "Cross solved", group: "CFOP", sNote: "F2L practice" },
  { id: "sbrx", name: "2nd block", group: "Roux" },
  { id: "cmll", name: "CMLL", group: "Roux" },
  { id: "lse", name: "LSE", group: "Roux" },
];

/** The 3x3x3 types apply to every 3x3x3 event (3x3, OH, BLD, FMC). */
const A_3X3_EVENTS: readonly EventId[] = ["333", "333oh", "333bf", "333fm"];

export function scrambleTypesFor(event: EventId): readonly ScrambleType[] {
  return A_3X3_EVENTS.includes(event) ? A_SCRAMBLE_TYPES : [];
}

export function getScrambleType(sId: string | undefined): ScrambleType | null {
  return A_SCRAMBLE_TYPES.find((t) => t.id === sId) ?? null;
}

/** The type a session really uses: only a known type of its event counts (others fall back to WCA). */
export function effectiveScrambleType(event: EventId, sType: string | undefined): ScrambleType | null {
  const type = getScrambleType(sType);
  return type && scrambleTypesFor(event).includes(type) ? type : null;
}

/** Key of the scramble queue: "333" (WCA) or "333:pll". */
export function scrambleKey(event: EventId, sType: string | undefined): string {
  const type = effectiveScrambleType(event, sType);
  return type ? `${event}:${type.id}` : event;
}

export function parseScrambleKey(sKey: string): { sEvent: string; sType: SubsetId | null } {
  const [sEvent = "", sType] = sKey.split(":");
  return { sEvent, sType: sType !== undefined && sType in M_SUBSETS ? (sType as SubsetId) : null };
}
