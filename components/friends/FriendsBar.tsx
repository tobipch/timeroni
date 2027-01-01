"use client";
import type { ReactNode } from "react";
import { PeopleIcon } from "@/components/Icons";

/**
 * The friends' line under the timer's header (user decision 2026-12-31): a quiet pill with the number of friends online
 * that opens the menu; for a notice it gets a soft point and the notice slides out from behind it. Only the pill takes
 * touches; the notice belongs to the timer. `nOnline` null = not known (no connection).
 */
export function FriendsBar({ nOnline, sKey, children, onOpen }: { nOnline: number | null; sKey: string; children: ReactNode; onOpen: () => void }) {
  return (
    <div className="fr-bar" data-note={children ? "" : undefined} data-testid="friends-bar">
      <button type="button" className="fr-pill" aria-label={`Friends${nOnline === null ? "" : `: ${nOnline} online`}. Open`} onClick={onOpen}>
        <span>
          <PeopleIcon width="18" height="18" />
          {nOnline}
        </span>
      </button>
      <span role="status" className="fr-status">
        {children && (
          <span key={sKey} className="fr-note" data-testid="friends-note">
            <span className="min-w-0 truncate">{children}</span>
          </span>
        )}
      </span>
    </div>
  );
}
