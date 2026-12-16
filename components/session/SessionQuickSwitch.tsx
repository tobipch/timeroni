"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Modal } from "@/components/Modal";
import { SessionBubbles } from "@/components/session/SessionBubbles";
import { getDataStore, useData } from "@/lib/data/client";
import { pushRecentSession, quickSwitchSessions } from "@/lib/data/recentSessions";
import type { Session } from "@/lib/db/schema";
import { getSettings } from "@/lib/settings/settings";

function Row({ session, bActive, onPick }: { session: Session; bActive: boolean; onPick: () => void }) {
  return (
    <li>
      <button
        type="button"
        aria-current={bActive ? "true" : undefined}
        className="relative flex w-full flex-col gap-1 overflow-hidden rounded-xl bg-surface-2 py-2 pr-3 pl-5 text-left"
        onClick={onPick}
      >
        {/* The active session: a strip on the leading edge, as on the Sessions tab. */}
        {bActive && <span aria-hidden="true" className="absolute inset-y-0 left-0 w-2 bg-linear-to-b from-gradient-from to-gradient-to" />}
        <span className="truncate text-lg leading-tight font-semibold">{session.name}</span> <SessionBubbles session={session} />
      </button>
    </li>
  );
}

/**
 * Quick switch (user request): a long press on the Sessions tab lists up to 3 pinned and up to 3
 * recently used sessions; a tap activates one and stays on the current screen.
 */
export function SessionQuickSwitch({ bOpen, onClose }: { bOpen: boolean; onClose: () => void }) {
  const data = useData();
  const sActiveId = data.activeSession?.id ?? null;
  const [mLastSolve, setLastSolve] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!bOpen) return;
    let bCancelled = false;
    getDataStore()
      .getLastSolveTimes()
      .then((m) => {
        if (!bCancelled) setLastSolve(m);
      })
      .catch((error: unknown) => {
        // Without solve times the list still works, ordered by this device's history and by name.
        getDataStore().logError("sessions", error instanceof Error ? error.message : String(error));
      });
    return () => {
      bCancelled = true;
    };
  }, [bOpen]);

  const lists = useMemo(() => {
    if (!bOpen) return null;
    const aHistory = getSettings().aRecentSessionIds;
    return quickSwitchSessions(data.sessions, sActiveId === null ? aHistory : pushRecentSession(aHistory, sActiveId), mLastSolve);
  }, [bOpen, data.sessions, sActiveId, mLastSolve]);

  const pick = (session: Session) => {
    onClose();
    void getDataStore().setActiveSession(session.id);
  };

  return (
    <Modal sTitle="Switch Session" bOpen={bOpen} onClose={onClose}>
      {lists && (
        <div className="flex flex-col gap-3" data-testid="session-quick-switch">
          {[
            { sTitle: "Pinned Sessions", aSessions: lists.aPinned },
            { sTitle: "Recent Sessions", aSessions: lists.aRecent },
          ]
            .filter((group) => group.aSessions.length > 0)
            .map((group) => (
              <section key={group.sTitle} className="flex flex-col gap-2">
                <h3 className="text-xs font-semibold tracking-wide text-muted uppercase">{group.sTitle}</h3>
                <ul className="flex flex-col gap-2" aria-label={group.sTitle}>
                  {group.aSessions.map((session) => (
                    <Row key={session.id} session={session} bActive={session.id === sActiveId} onPick={() => pick(session)} />
                  ))}
                </ul>
              </section>
            ))}
          <Link href="/sessions" className="py-1 text-center font-semibold text-accent-text" onClick={onClose}>
            All Sessions
          </Link>
        </div>
      )}
    </Modal>
  );
}
