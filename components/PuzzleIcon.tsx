import type { ReactNode } from "react";
import { TimerIcon } from "@/components/Icons";
import type { Session, SessionType } from "@/lib/db/schema";
import type { EventId } from "@/lib/scramble/events";

/**
 * Puzzle icon from the cubing/icons font (MIT, loaded globally in the layout). The font glyphs
 * are square, so the font size is the icon size.
 */
export function PuzzleIcon({ event, nSize, sClassName = "" }: { event: EventId; nSize: number; sClassName?: string }) {
  // The font has no relay glyph: three stacked cubes of our own.
  if (event === "relay") {
    return (
      <span aria-hidden="true" className={`inline-block leading-none ${sClassName}`} style={{ width: nSize, height: nSize }}>
        <svg viewBox="0 0 24 24" width={nSize} height={nSize} fill="currentColor">
          <rect x="1.5" y="13" width="9.5" height="9.5" rx="1.8" />
          <rect x="13" y="13" width="9.5" height="9.5" rx="1.8" />
          <rect x="7.25" y="1.5" width="9.5" height="9.5" rx="1.8" />
        </svg>
      </span>
    );
  }
  return <span aria-hidden="true" className={`cubing-icon event-${event} inline-block leading-none ${sClassName}`} style={{ fontSize: nSize }} />;
}

function TypeSvg({ nSize, children }: { nSize: number; children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" width={nSize} height={nSize} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

/** Own icons for the session types (CubeTime uses SF Symbols, which may not be used here). */
export function SessionTypeIcon({ type, nSize }: { type: SessionType; nSize: number }) {
  switch (type) {
    case "standard":
      return (
        <TypeSvg nSize={nSize}>
          <rect x="3" y="3" width="18" height="18" rx="4" />
          <circle cx="12" cy="13" r="4.5" />
          <path d="M12 13v-2.2M10.8 6.5h2.4" />
        </TypeSvg>
      );
    case "multiphase":
      return (
        <TypeSvg nSize={nSize}>
          <rect x="4" y="8" width="16" height="12" rx="2.5" />
          <path d="M6.5 5h11M9 2.5h6" />
        </TypeSvg>
      );
    case "playground":
      return (
        <TypeSvg nSize={nSize}>
          <rect x="3" y="8" width="13" height="13" rx="2.5" />
          <path d="M8 5.5V5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-.5" />
        </TypeSvg>
      );
    case "compsim":
      return (
        <TypeSvg nSize={nSize}>
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18M12 3c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9c-2.5-2.5-3.5-5.5-3.5-9s1-6.5 3.5-9z" />
        </TypeSvg>
      );
    case "timeronly":
      return <TimerIcon width={nSize} height={nSize} />;
  }
}

/** CubeTime's session icon: the puzzle for standard sessions, otherwise the type icon. */
export function SessionIcon({ session, nSize }: { session: Pick<Session, "type" | "event">; nSize: number }) {
  return session.type === "standard" ? <PuzzleIcon event={session.event} nSize={nSize} /> : <SessionTypeIcon type={session.type} nSize={nSize} />;
}
