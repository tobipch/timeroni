"use client";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { PinIcon } from "@/components/Icons";
import { PuzzleIcon, SessionTypeIcon } from "@/components/PuzzleIcon";
import { requestOnSessions } from "@/components/session/sessionsRequest";
import { getDataStore, useData } from "@/lib/data/client";
import { pushRecentSession, quickSwitchSessions } from "@/lib/data/recentSessions";
import type { Session } from "@/lib/db/schema";
import { getEvent } from "@/lib/scramble/events";
import { triggerHaptic } from "@/lib/platform/haptics";
import { countSignal } from "@/lib/signals/collect";
import { getSettings } from "@/lib/settings/settings";

const N_GAP_PX = 8;
const N_EDGE_PX = 8;
/** Longest wait for the solve times that order the tiles; the menu then opens without them. */
const N_ORDER_WAIT_MS = 300;
/** Tiles the sliding finger can let go on; the value is the name shown above the menu. */
const S_SLIDE_ATTRIBUTE = "data-slide-name";
/** Five tiles per row fill the width of a phone; below this width they would cut words like "Summoning" in two. */
const N_FIVE_TILES_MIN_WIDTH_PX = 375;
const tilesPerRow = () => (window.innerWidth >= N_FIVE_TILES_MIN_WIDTH_PX ? 5 : 4);
/** 72 px, a little less where five would not fit (32 px = screen edges, menu padding and gaps);
 * no side padding below 390 px, so names have as much room there as on a 390 px phone. */
const S_TILE = "relative flex w-[72px] min-[375px]:max-w-[calc((100vw-32px)/5)] flex-col items-center gap-1 rounded-[9px] px-0.5 min-[375px]:max-[389.9px]:px-0 pt-2 pb-1.5";

/** The tile under the sliding finger. */
const S_TARGET = "bg-accent text-white";
const S_NEW_ID = "new";

interface Place {
  menu: CSSProperties;
  /** Left of the arrow inside the menu (bottom bar only; none next to the side bar). */
  nArrowLeft: number | null;
}

function Tile({ session, bActive, bTarget, onPick }: { session: Session; bActive: boolean; bTarget: boolean; onPick: () => void }) {
  const bPinned = session.bPinned === true;
  return (
    <button
      type="button"
      aria-current={bActive ? "true" : undefined}
      aria-label={[session.name, getEvent(session.event).name, ...(bPinned ? ["pinned"] : [])].join(", ")}
      data-slide-name={session.name}
      data-slide-id={session.id}
      className={`${S_TILE} ${bTarget ? S_TARGET : bActive ? "bg-fg/12" : ""}`}
      onClick={onPick}
    >
      {session.type === "timeronly" ? <SessionTypeIcon type="timeronly" nSize={22} /> : <PuzzleIcon event={session.event} nSize={22} />}
      <span className="max-w-full text-center text-[11px] leading-tight [overflow-wrap:anywhere]">{session.name}</span>
      {bPinned && <PinIcon className="absolute top-1 right-1.5 text-muted" />}
    </button>
  );
}

/**
 * Quick switch (user request, compact variant "C"): a long press on the Sessions tab shows a small menu right
 * above the tab bar with up to 5 pinned and up to 5 recently used sessions as tiles (puzzle icon over the name; 4 and
 * 4 on narrow phones).
 * A tap activates the session and stays on the current screen; so does letting go on a tile with the finger that
 * opened the menu (user request 2026-12-23, hold and slide). Letting go elsewhere leaves the menu open. With a single session there is a "New" tile.
 */
export function SessionQuickSwitch({ bOpen, onClose }: { bOpen: boolean; onClose: () => void }) {
  const data = useData();
  const router = useRouter();
  const sPath = usePathname();
  const sActiveId = data.activeSession?.id ?? null;
  const [mLastSolve, setLastSolve] = useState<Record<string, number> | null>(null);
  const [place, setPlace] = useState<Place | null>(null);
  const [slide, setSlide] = useState<{ sId: string; sName: string } | null>(null);
  const elMenu = useRef<HTMLDivElement>(null);
  const elName = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (!bOpen) return;
    let bCancelled = false;
    // The order is fixed before the tiles show: they must not change places under a sliding finger.
    const show = (m: Record<string, number>) => {
      if (!bCancelled) setLastSolve((mShown) => mShown ?? m);
    };
    const nTimer = window.setTimeout(() => show({}), N_ORDER_WAIT_MS);
    getDataStore()
      .getLastSolveTimes()
      .then(show)
      .catch((error: unknown) => {
        // Without solve times the menu still works, ordered by this device's history and by name.
        getDataStore().logError("sessions", error instanceof Error ? error.message : String(error));
        show({});
      });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onClose);
    return () => {
      bCancelled = true;
      window.clearTimeout(nTimer);
      setLastSolve(null);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onClose);
    };
  }, [bOpen, onClose]);

  // Hold and slide: the press that opened the menu is still down (after a right click it is not, then the first
  // press of a normal click ends this at once).
  useEffect(() => {
    if (!bOpen) return;
    let elTarget: HTMLElement | null = null;
    const onMove = (e: PointerEvent) => {
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>(`[${S_SLIDE_ATTRIBUTE}]`) ?? null;
      if (el === elTarget) return;
      elTarget = el;
      if (el) triggerHaptic("start");
      setSlide(el ? { sId: el.dataset.slideId ?? "", sName: el.getAttribute(S_SLIDE_ATTRIBUTE) ?? "" } : null);
    };
    const stop = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", stop);
      window.removeEventListener("pointerdown", stop, true);
      setSlide(null);
    };
    const onUp = () => {
      const el = elTarget;
      stop();
      el?.click();
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", stop);
    window.addEventListener("pointerdown", stop, true);
    return stop;
  }, [bOpen]);

  const lists = useMemo(() => {
    if (!bOpen || !mLastSolve) return null;
    const aHistory = getSettings().aRecentSessionIds;
    return quickSwitchSessions(data.sessions, sActiveId === null ? aHistory : pushRecentSession(aHistory, sActiveId), mLastSolve, tilesPerRow());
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

  // The large name is centred over the menu but never leaves the screen.
  useLayoutEffect(() => {
    const el = elName.current;
    const menu = elMenu.current?.getBoundingClientRect();
    if (!slide || !el || !menu) return;
    const nCentred = menu.left + (menu.width - el.offsetWidth) / 2;
    const nLeft = Math.max(N_EDGE_PX, Math.min(window.innerWidth - N_EDGE_PX - el.offsetWidth, nCentred));
    el.style.left = `${nLeft - menu.left}px`;
  }, [slide]);

  useEffect(() => {
    if (place) elMenu.current?.querySelector<HTMLElement>("[aria-current='true']")?.focus({ preventScroll: true });
  }, [place]);

  if (!bOpen || !lists) return null;
  const pick = (session: Session) => {
    onClose();
    if (session.id !== sActiveId) countSignal("switch_menu");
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
        {slide && (
          // Large above the menu: the finger covers the tile.
          <p ref={elName} className="pointer-events-none absolute bottom-full mb-3 w-max max-w-[calc(100vw-16px)] rounded-[20px] bg-accent px-4 py-1.5 text-center text-lg leading-snug font-semibold text-balance text-white [overflow-wrap:anywhere]" data-testid="quick-switch-name">
            {slide.sName}
          </p>
        )}
        {aRows.map((row, i) => (
          <div key={row.sLabel}>
            {i > 0 && <div className="mx-1.5 my-0.5 border-t border-fg/15" />}
            <div className="flex gap-0.5" role="group" aria-label={row.sLabel}>
              {row.aSessions.map((session) => (
                <Tile key={session.id} session={session} bActive={session.id === sActiveId} bTarget={slide?.sId === session.id} onPick={() => pick(session)} />
              ))}
              {row.bNew && (
                <button
                  type="button"
                  data-slide-name="New Session"
                  data-slide-id={S_NEW_ID}
                  className={`${S_TILE} ${slide?.sId === S_NEW_ID ? S_TARGET : "text-accent-text"}`}
                  onClick={() => {
                    onClose();
                    requestOnSessions("new");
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
