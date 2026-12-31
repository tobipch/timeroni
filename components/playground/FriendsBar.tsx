"use client";
import type { ReactNode } from "react";
import { PeopleIcon } from "@/components/Icons";

/**
 * The friends' line under the timer's header (user decision 2026-12-31): a quiet pill with the number of people that
 * opens the overview; for a notice it gets a soft point and the notice slides out from behind it. Only the number
 * takes touches; the notice belongs to the timer.
 */
export function FriendsBar({ nLive, sKey, children, onOpen }: { nLive: number; sKey: string; children: ReactNode; onOpen: () => void }) {
  return (
    <div className="pg-bar" data-note={children ? "" : undefined} data-testid="pg-bar">
      <button type="button" className="pg-live" aria-label={`Playground: ${nLive} live. Open`} onClick={onOpen}>
        <span>
          <PeopleIcon width="18" height="18" />
          {nLive}
        </span>
      </button>
      <span role="status" className="pg-status">
        {children && (
          <span key={sKey} className="pg-note" data-testid="pg-note">
            <span className="min-w-0 truncate">{children}</span>
          </span>
        )}
      </span>
    </div>
  );
}
