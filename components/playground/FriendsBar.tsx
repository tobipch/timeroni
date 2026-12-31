"use client";
import type { ReactNode } from "react";
import { PeopleIcon } from "@/components/Icons";

/**
 * The friends' line under the timer's header (user decision 2026-12-31): like a breadcrumb, the bright part with the
 * number of people opens the overview, a lighter part comes out of it for a notice and goes again. Only the bright part
 * takes touches; the rest belongs to the timer.
 */
export function FriendsBar({ nLive, sKey, children, onOpen }: { nLive: number; sKey: string; children: ReactNode; onOpen: () => void }) {
  return (
    <div className="pg-bar" data-testid="pg-bar">
      <button type="button" className="pg-live" aria-label={`Playground: ${nLive} live. Open`} onClick={onOpen}>
        <span>
          <PeopleIcon width="20" height="20" />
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
