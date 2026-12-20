export interface CubeEvent {
  id: string;
  name: string;
  /** Puzzle id understood by cubing.js TwistyPlayer. */
  puzzle: string;
}

export const A_EVENTS = [
  { id: "333", name: "3x3", puzzle: "3x3x3" },
  { id: "222", name: "2x2", puzzle: "2x2x2" },
  { id: "444", name: "4x4", puzzle: "4x4x4" },
  { id: "555", name: "5x5", puzzle: "5x5x5" },
  { id: "666", name: "6x6", puzzle: "6x6x6" },
  { id: "777", name: "7x7", puzzle: "7x7x7" },
  { id: "333bf", name: "3BLD", puzzle: "3x3x3" },
  { id: "444bf", name: "4BLD", puzzle: "4x4x4" },
  { id: "555bf", name: "5BLD", puzzle: "5x5x5" },
  // Results are solved / attempted cubes and a time (lib/stats/multi.ts); scrambles are 3BLD ones.
  { id: "333mbf", name: "MultiBLD", puzzle: "3x3x3" },
  { id: "333fm", name: "FMC", puzzle: "3x3x3" },
  { id: "333oh", name: "OH", puzzle: "3x3x3" },
  { id: "clock", name: "Clock", puzzle: "clock" },
  { id: "minx", name: "Megaminx", puzzle: "megaminx" },
  { id: "pyram", name: "Pyraminx", puzzle: "pyraminx" },
  { id: "skewb", name: "Skewb", puzzle: "skewb" },
  { id: "sq1", name: "Square-1", puzzle: "square1" },
  // Official WCA event (user request); cubing.js generates random-state scrambles and draws it.
  { id: "fto", name: "FTO", puzzle: "fto" },
  // Several puzzles in one attempt (lib/scramble/relay.ts); "relay" is not a cubing.js puzzle, every part is drawn on its own.
  { id: "relay", name: "Relay", puzzle: "relay" },
] as const satisfies readonly CubeEvent[];

export type EventId = (typeof A_EVENTS)[number]["id"];

export const A_EVENT_IDS = A_EVENTS.map((e) => e.id) as [EventId, ...EventId[]];

export function getEvent(id: EventId): CubeEvent {
  return A_EVENTS.find((e) => e.id === id) ?? A_EVENTS[0];
}

/** Events whose result is not a time on the timer (move count, cubes): entry fields instead of the timer. */
export type CountKind = "fmc" | "multi";
export function countKindOf(event: string | null | undefined): CountKind | null {
  return event === "333fm" ? "fmc" : event === "333mbf" ? "multi" : null;
}

/** Events a session of this type can have: comp sim has no MultiBLD (no rounds), multiphase only timed events. */
export function eventsForSessionType(type: string): readonly (typeof A_EVENTS)[number][] {
  if (type === "multiphase") return A_EVENTS.filter((e) => countKindOf(e.id) === null);
  // Comp sim rounds are WCA events: no MultiBLD (no rounds), no relays.
  if (type === "compsim") return A_EVENTS.filter((e) => e.id !== "333mbf" && e.id !== "relay");
  return A_EVENTS;
}

/** Races on a timer (Versus, Cube Battle): timed events only. */
export const A_TIMED_EVENTS: readonly (typeof A_EVENTS)[number][] = A_EVENTS.filter((e) => countKindOf(e.id) === null);
