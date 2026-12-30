import type { Session } from "@/lib/db/schema";
import type { Settings } from "@/lib/settings/schema";
import type { EventId } from "./events";
import { scrambleKey } from "./scrambleTypes";

/** Events whose scrambles are searched for up to seconds (the first one in a visit also builds its tables). */
const A_SLOW_EVENTS: readonly EventId[] = ["444", "444bf", "sq1", "fto", "333fm", "relay"];
/** One search each: enough for the sessions people switch between. */
const N_RESERVE_MAX = 6;

type ReserveSession = Pick<Session, "id" | "event" | "type" | "scrambleType" | "bPinned">;

/** Queue keys of the other sessions with slow scrambles, pinned sessions first (lib/scramble/scrambleQueue.ts, setReserve). */
export function reserveKeys(aSessions: readonly ReserveSession[], sActiveId: string | null, { bldScrambleSpec, stepScrambleSpec }: Pick<Settings, "bldScrambleSpec" | "stepScrambleSpec">): string[] {
  const aKeys = aSessions
    .filter((s) => s.id !== sActiveId && s.type !== "timeronly" && A_SLOW_EVENTS.includes(s.event))
    .sort((a, b) => Number(b.bPinned ?? false) - Number(a.bPinned ?? false))
    .map((s) => scrambleKey(s.event, s.type === "compsim" ? undefined : s.scrambleType, bldScrambleSpec, stepScrambleSpec));
  return [...new Set(aKeys)].slice(0, N_RESERVE_MAX);
}
