import type { Session } from "@/lib/db/schema";
import { A_EVENTS } from "@/lib/scramble/events";
import { effectiveScrambleType } from "@/lib/scramble/scrambleTypes";

/** Solve count in the row's small box: exact below 1000, then "4.8k" (truncated, never rounded up). */
export function shortCount(n: number): string {
  return n < 1000 ? String(n) : `${Math.floor(n / 100) / 10}k`;
}

/** Text after the name: scramble type ("WCA" or e.g. "Yau L8E"), plus the session type where it matters. */
export function sessionTypeText(session: Session): {
  sScramble: string | null;
  sType: string | null;
} {
  if (session.type === "playground")
    return { sScramble: null, sType: "Playground" };
  if (session.type === "timeronly")
    return { sScramble: null, sType: "Timer Only" };
  const scrambleType =
    session.type === "compsim"
      ? null
      : effectiveScrambleType(session.event, session.scrambleType);
  return {
    sScramble: scrambleType ? scrambleType.name : "WCA",
    sType:
      session.type === "multiphase"
        ? "Multiphase"
        : session.type === "compsim"
          ? "Compsim"
          : null,
  };
}

/** Group key: the event, or the type for playground (its event changes) and timer only (no event). */
export function groupKey(session: Session): string {
  return session.type === "playground" || session.type === "timeronly"
    ? session.type
    : session.event;
}

/** Order of the groups: events as in the event list, then Playground, then Timer Only. */
const A_GROUP_ORDER: readonly string[] = [
  ...A_EVENTS.map((e) => e.id),
  "playground",
  "timeronly",
];

/** Non-pinned sessions grouped by event (user design 2026-12-17), by name inside a group. */
export function groupSessions(aSessions: readonly Session[]): Session[][] {
  const M_groups = new Map<string, Session[]>();
  for (const session of [...aSessions].sort((a, b) =>
    a.name.localeCompare(b.name),
  )) {
    const sKey = groupKey(session);
    M_groups.set(sKey, [...(M_groups.get(sKey) ?? []), session]);
  }
  return [...M_groups.entries()]
    .sort((a, b) => A_GROUP_ORDER.indexOf(a[0]) - A_GROUP_ORDER.indexOf(b[0]))
    .map(([, aGroup]) => aGroup);
}
