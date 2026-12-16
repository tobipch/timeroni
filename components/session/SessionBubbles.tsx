import { PuzzleIcon, SessionIcon } from "@/components/PuzzleIcon";
import type { Session, SessionType } from "@/lib/db/schema";
import { getEvent } from "@/lib/scramble/events";

export const S_BUBBLE = "inline-flex h-6 items-center gap-1 rounded-md bg-surface-2 px-2 text-xs font-medium";

const M_BUBBLE: Record<SessionType, string> = {
  standard: "Standard",
  multiphase: "Multiphase",
  playground: "Playground",
  compsim: "Compsim",
  timeronly: "Timer Only",
};

/** The text of the first bubble: the puzzle for standard sessions, else the type. */
export function firstBubble(session: Session): string {
  return session.type === "standard" ? getEvent(session.event).name : M_BUBBLE[session.type];
}

/** CubeTime's session bubbles: type (or puzzle for standard sessions), plus the puzzle for multiphase / comp sim. */
export function SessionBubbles({ session }: { session: Session }) {
  const event = getEvent(session.event);
  return (
    <span className="flex flex-wrap gap-1.5">
      <span className={S_BUBBLE}>
        <SessionIcon session={session} nSize={14} />
        {firstBubble(session)}
      </span>
      {/* Whitespace between flex items does not render, but keeps the words apart in the accessible name. */}
      {(session.type === "multiphase" || session.type === "compsim") && " "}
      {(session.type === "multiphase" || session.type === "compsim") && (
        <span className={S_BUBBLE}>
          <PuzzleIcon event={session.event} nSize={14} />
          {event.name}
        </span>
      )}
    </span>
  );
}
