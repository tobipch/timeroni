import type { EventId } from "./events";

/**
 * Relays (user request): one attempt over several puzzles, timed as one. The scramble is one text with
 * a labelled line per puzzle ("2x2: R U2 ...", "3x3: ..."); a Megaminx part keeps its own line breaks.
 */
export const A_RELAY_TYPES = [
  { id: "r234", name: "2-4", group: "Cubes", aParts: ["222", "333", "444"] },
  { id: "r2345", name: "2-5", group: "Cubes", aParts: ["222", "333", "444", "555"] },
  { id: "r23456", name: "2-6", group: "Cubes", aParts: ["222", "333", "444", "555", "666"] },
  { id: "r234567", name: "2-7", group: "Cubes", aParts: ["222", "333", "444", "555", "666", "777"] },
  {
    id: "mguild",
    name: "Mini Guildford",
    group: "Guildford",
    sNote: "2x2-5x5, OH, Clock, Megaminx, Pyraminx, Skewb, Square-1",
    aParts: ["222", "333", "444", "555", "333oh", "clock", "minx", "pyram", "skewb", "sq1"],
  },
  {
    id: "guild",
    name: "Guildford",
    group: "Guildford",
    sNote: "2x2-7x7, OH, Clock, Megaminx, Pyraminx, Skewb, Square-1",
    aParts: ["222", "333", "444", "555", "666", "777", "333oh", "clock", "minx", "pyram", "skewb", "sq1"],
  },
  { id: "rminx", name: "Minx relay", group: "Other puzzles", sNote: "Pyraminx, Skewb, Megaminx", aParts: ["pyram", "skewb", "minx"] },
  { id: "r3x3_3", name: "3 3x3s", group: "Same puzzle", aParts: ["333", "333", "333"] },
  { id: "r3x3_5", name: "5 3x3s", group: "Same puzzle", aParts: ["333", "333", "333", "333", "333"] },
  { id: "r3x3_10", name: "10 3x3s", group: "Same puzzle", aParts: Array.from({ length: 10 }, () => "333") },
  { id: "r2x2_3", name: "3 2x2s", group: "Same puzzle", aParts: ["222", "222", "222"] },
  { id: "roh_3", name: "3 OH", group: "Same puzzle", aParts: ["333oh", "333oh", "333oh"] },
] as const satisfies readonly { id: string; name: string; group: string; sNote?: string; aParts: readonly EventId[] }[];

export type RelayTypeId = (typeof A_RELAY_TYPES)[number]["id"];
export type RelayGroup = (typeof A_RELAY_TYPES)[number]["group"];

/** A relay session without a chosen type (also comp sim, Versus "WCA") uses 2-4. */
export const S_DEFAULT_RELAY: RelayTypeId = "r234";

export function isRelayType(sId: string | undefined): sId is RelayTypeId {
  return A_RELAY_TYPES.some((t) => t.id === sId);
}

export function relayParts(sId: string | undefined): readonly EventId[] {
  return (A_RELAY_TYPES.find((t) => t.id === sId) ?? A_RELAY_TYPES[0]).aParts;
}

const M_LABEL: Partial<Record<EventId, string>> = {
  "222": "2x2",
  "333": "3x3",
  "444": "4x4",
  "555": "5x5",
  "666": "6x6",
  "777": "7x7",
  "333oh": "OH",
  clock: "Clock",
  minx: "Megaminx",
  pyram: "Pyraminx",
  skewb: "Skewb",
  sq1: "Square-1",
};
const M_EVENT_OF_LABEL = new Map(Object.entries(M_LABEL).map(([sEvent, sLabel]) => [sLabel, sEvent as EventId]));

/** The part labels: the puzzle, numbered where it repeats ("3x3 #1", "3x3 #2"). */
export function relayLabels(aParts: readonly EventId[]): string[] {
  const nCount = (e: EventId) => aParts.filter((p) => p === e).length;
  const mSeen = new Map<EventId, number>();
  return aParts.map((e) => {
    const sLabel = M_LABEL[e] ?? e;
    if (nCount(e) === 1) return sLabel;
    const n = (mSeen.get(e) ?? 0) + 1;
    mSeen.set(e, n);
    return `${sLabel} #${n}`;
  });
}

export function joinRelay(aParts: readonly EventId[], aScrambles: readonly string[]): string {
  const aLabels = relayLabels(aParts);
  return aParts.map((_, i) => `${aLabels[i]}: ${aScrambles[i] ?? ""}`).join("\n");
}

export interface RelayPart {
  sLabel: string;
  event: EventId;
  sScramble: string;
}

const RE_PART = /^([A-Za-z0-9-]+(?: [A-Za-z]+)?)(?: #\d+)?: (.*)$/;

/** The parts of a relay scramble, or null when the text is not one (first line without a known label). */
export function parseRelay(sScramble: string): RelayPart[] | null {
  const aParts: RelayPart[] = [];
  for (const sLine of sScramble.split("\n")) {
    const match = RE_PART.exec(sLine);
    const event = match ? M_EVENT_OF_LABEL.get(match[1] ?? "") : undefined;
    const last = aParts.at(-1);
    if (match && event) aParts.push({ sLabel: sLine.slice(0, sLine.indexOf(": ")), event, sScramble: match[2] ?? "" });
    else if (last) last.sScramble += `\n${sLine}`;
    else return null;
  }
  return aParts.length > 1 ? aParts : null;
}
