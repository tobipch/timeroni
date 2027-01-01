"use client";
import type { ReactNode } from "react";
import { PeopleIcon } from "@/components/Icons";

/**
 * The friends' line under the timer's header (user decision 2026-12-31): a quiet pill with the number of friends online
 * that opens the menu; for a notice it gets a soft point and the notice slides out from behind it. Only the pill takes
 * touches; the notice belongs to the timer. `nOnline` null = not known (no connection). A red dot: messages that are not read.
 */
export function FriendsBar({ nOnline, nUnread, sKey, children, onOpen }: { nOnline: number | null; nUnread: number; sKey: string; children: ReactNode; onOpen: () => void }) {
  return (
    <div className="fr-bar" data-note={children ? "" : undefined} data-testid="friends-bar">
      <button type="button" className="fr-pill" aria-label={`Friends${nOnline === null ? "" : `: ${nOnline} online`}${nUnread > 0 ? `, ${nUnread} new ${nUnread === 1 ? "message" : "messages"}` : ""}. Open`} onClick={onOpen}>
        <span>
          <PeopleIcon width="18" height="18" />
          {nOnline}
          {nUnread > 0 && <i className="h-2 w-2 rounded-full bg-holding" data-testid="friends-unread" />}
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
