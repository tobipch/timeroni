import { sessionsFor } from "@/lib/data/saveTimes";
import type { Session } from "@/lib/db/schema";
import type { EventId } from "@/lib/scramble/events";
import { effectiveScrambleType } from "@/lib/scramble/scrambleTypes";

/* Which session the solves of a race go to (user request 2027-01-01: the fitting one, or a temporary one). */

/** Instead of a session's id: a new one for this race only; what happens with it is asked at the end. */
export const S_TEMPORARY = "new";

/** A normal session of the event with WCA scrambles; PLL times and race times do not belong together. */
export const fitsRace = (session: Session, event: EventId): boolean => sessionsFor([session], event).length > 0 && effectiveScrambleType(session.event, session.scrambleType) === null;

export const raceSessions = (aSessions: readonly Session[], event: EventId): Session[] => aSessions.filter((s) => fitsRace(s, event));

/** The open session if it fits, else the fitting one used last, else a temporary one. */
export function suggestedSession(aSessions: readonly Session[], sActiveId: string | null, aRecentIds: readonly string[], event: EventId): string {
  const aFit = raceSessions(aSessions, event);
  const sId = [sActiveId, ...aRecentIds].find((s) => aFit.some((f) => f.id === s));
  return sId ?? aFit[0]?.id ?? S_TEMPORARY;
}
