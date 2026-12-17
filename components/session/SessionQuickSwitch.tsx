"use client";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { PinIcon } from "@/components/Icons";
import { PuzzleIcon, SessionTypeIcon } from "@/components/PuzzleIcon";
import { requestNewSession } from "@/components/session/newSessionRequest";
import { getDataStore, useData } from "@/lib/data/client";
import { pushRecentSession, quickSwitchSessions } from "@/lib/data/recentSessions";
import type { Session } from "@/lib/db/schema";
import { getEvent } from "@/lib/scramble/events";
import { getSettings } from "@/lib/settings/settings";

const N_GAP_PX = 8;
const N_EDGE_PX = 8;
const S_TILE = "relative flex w-[62px] flex-col items-center gap-1 rounded-[9px] px-0.5 pt-2 pb-1.5";

interface Place {
  menu: CSSProperties;
  /** Left of the arrow inside the menu (bottom bar only; none next to the side bar). */
  nArrowLeft: number | null;
}

function Tile({ session, bActive, onPick }: { session: Session; bActive: boolean; onPick: () => void }) {
  const bPinned = session.bPinned === true;
  return (
    <button
      type="button"
      aria-current={bActive ? "true" : undefined}
      aria-label={[session.name, getEvent(session.event).name, ...(bPinned ? ["pinned"] : [])].join(", ")}
      className={`${S_TILE} ${bActive ? "bg-fg/12" : ""}`}
      onClick={onPick}
    >
      {session.type === "timeronly" ? <SessionTypeIcon type="timeronly" nSize={22} /> : <PuzzleIcon event={session.event} nSize={22} />}
      <span className="max-w-full truncate text-[11px] leading-tight">{session.name}</span>
      {bPinned && <PinIcon className="absolute top-1 right-1.5 text-muted" />}
    </button>
  );
}

/**
 * Quick switch (user request, compact variant "C"): a long press on the Sessions tab shows a small menu right
 * above the tab bar with up to 3 pinned and up to 3 recently used sessions as tiles (puzzle icon over the name).
 * A tap activates the session and stays on the current screen. With a single session there is a "New" tile.
 */
export function SessionQuickSwitch({ bOpen, onClose }: { bOpen: boolean; onClose: () => void }) {
  const data = useData();
  const router = useRouter();
  const sPath = usePathname();
  const sActiveId = data.activeSession?.id ?? null;
  const [mLastSolve, setLastSolve] = useState<Record<string, number>>({});
  const [place, setPlace] = useState<Place | null>(null);
  const elMenu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!bOpen) return;
    let bCancelled = false;
    getDataStore()
      .getLastSolveTimes()
      .then((m) => {
        if (!bCancelled) setLastSolve(m);
      })
      .catch((error: unknown) => {
        // Without solve times the menu still works, ordered by this device's history and by name.
        getDataStore().logError("sessions", error instanceof Error ? error.message : String(error));
      });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onClose);
    return () => {
      bCancelled = true;
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onClose);
    };
  }, [bOpen, onClose]);

  const lists = useMemo(() => {
    if (!bOpen) return null;
    const aHistory = getSettings().aRecentSessionIds;
    return quickSwitchSessions(data.sessions, sActiveId === null ? aHistory : pushRecentSession(aHistory, sActiveId), mLastSolve);
  }, [bOpen, data.sessions, sActiveId, mLastSolve]);
  const bNewTile = data.sessions.filter((s) => !s.deleted).length < 2;

  // Placed against the Sessions tab once the menu has its size: above the bottom bar, or right of the side bar.
  useLayoutEffect(() => {
    const el = elMenu.current;
    const elTab = document.querySelector<HTMLElement>('nav.app-nav a[href="/sessions"]');
    const elNav = elTab?.closest("nav");
    if (!bOpen || !el || !elTab || !elNav) return;
    const tab = elTab.getBoundingClientRect();
    const nav = elNav.getBoundingClientRect();
    if (nav.height > nav.width) {
      const nTop = Math.max(N_EDGE_PX, Math.min(window.innerHeight - N_EDGE_PX - el.offsetHeight, tab.top + tab.height / 2 - el.offsetHeight / 2));
      setPlace({ menu: { left: nav.right + N_GAP_PX, top: nTop }, nArrowLeft: null });
      return;
    }
    const nCenter = tab.left + tab.width / 2;
    const nLeft = Math.max(N_EDGE_PX, Math.min(window.innerWidth - N_EDGE_PX - el.offsetWidth, nCenter - el.offsetWidth / 2));
    setPlace({ menu: { left: nLeft, bottom: window.innerHeight - nav.top + N_GAP_PX }, nArrowLeft: nCenter - nLeft - 6 });
  }, [bOpen, lists, bNewTile]);

  useEffect(() => {
    if (place) elMenu.current?.querySelector<HTMLElement>("[aria-current='true']")?.focus({ preventScroll: true });
  }, [place]);

  if (!bOpen || !lists) return null;
  const pick = (session: Session) => {
    onClose();
    void getDataStore().setActiveSession(session.id);
  };
  const aRows = [
    { sLabel: "Pinned Sessions", aSessions: lists.aPinned, bNew: false },
    { sLabel: "Recent Sessions", aSessions: lists.aRecent, bNew: bNewTile },
  ].filter((row) => row.aSessions.length > 0 || row.bNew);
  return createPortal(
    <>
      {/* Dims and blurs the screen behind the menu; the tab bar (z-30) stays sharp above it. The menu (z-45) also sits above the banners (install hint z-40), which would otherwise cover it on an iPhone. */}
      <div className="fixed inset-0 z-[29] bg-black/35 backdrop-blur-[6px]" data-testid="quick-switch-backdrop" onClick={onClose} />
      <div
        ref={elMenu}
        role="dialog"
        aria-modal="true"
        aria-label="Switch Session"
        data-testid="session-quick-switch"
        className="fixed z-[45] rounded-[14px] bg-surface/85 p-1 text-fg shadow-[0_8px_30px_rgba(0,0,0,.45)] backdrop-blur-2xl backdrop-saturate-150"
        style={place?.menu ?? { left: 0, bottom: 0, visibility: "hidden" }}
      >
        {aRows.map((row, i) => (
          <div key={row.sLabel}>
            {i > 0 && <div className="mx-1.5 my-0.5 border-t border-fg/15" />}
            <div className="flex gap-0.5" role="group" aria-label={row.sLabel}>
              {row.aSessions.map((session) => (
                <Tile key={session.id} session={session} bActive={session.id === sActiveId} onPick={() => pick(session)} />
              ))}
              {row.bNew && (
                <button
                  type="button"
                  className={`${S_TILE} text-accent-text`}
                  onClick={() => {
                    onClose();
                    requestNewSession();
                    if (sPath !== "/sessions") router.push("/sessions");
                  }}
                >
                  <span aria-hidden="true" className="text-[24px] leading-[22px]">
                    +
                  </span>
                  <span className="text-[11px] leading-tight">New</span>
                </button>
              )}
            </div>
          </div>
        ))}
        {place?.nArrowLeft != null && (
          <span
            aria-hidden="true"
            className="absolute top-full h-0 w-0 border-x-[6px] border-t-[6px] border-x-transparent border-t-surface/85"
            style={{ left: place.nArrowLeft }}
          />
        )}
      </div>
    </>,
    document.body,
  );
}
