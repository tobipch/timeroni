"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useState, useSyncExternalStore, type ComponentType } from "react";
import { closeGroup } from "@/components/settings/settingsGroup";
import { SessionQuickSwitch } from "@/components/session/SessionQuickSwitch";
import { useUnseenUpdate } from "@/components/updates/useUnseenUpdate";
import { isRaceTurn, subscribeTimerRace } from "@/lib/play/timerRace";
import { useLongPress } from "@/components/useLongPress";
import { ChartIcon, GearIcon, HourglassIcon, ListIcon, TimerIcon, type TabIconProps } from "@/components/Icons";

const A_ITEMS: { sHref: string; sLabel: string; Icon: ComponentType<TabIconProps> }[] = [
  { sHref: "/", sLabel: "Timer", Icon: TimerIcon },
  { sHref: "/times", sLabel: "Times", Icon: HourglassIcon },
  { sHref: "/stats", sLabel: "Stats", Icon: ChartIcon },
  { sHref: "/sessions", sLabel: "Sessions", Icon: ListIcon },
  { sHref: "/settings", sLabel: "Settings", Icon: GearIcon },
];

/** Shorter than other long presses: the menu is on the way of one movement (hold, slide, let go). */
const N_QUICK_SWITCH_MS = 300;

/**
 * Icon tab bar as in CubeTime: a 50 px rounded bar (16 px from the sides) above the home indicator,
 * base colour on the timer and card colour elsewhere; the selected tab shows the filled icon and a
 * capsule below it (gradient on the timer). Left side bar on wide screens. Hidden during a solve.
 * A red dot on Settings: new features under Settings > Updates; on Timer: a race waits for the own solve.
 * A long press on the Sessions tab opens the quick switch and stays on the current screen; the finger can
 * slide on to a session and let go there.
 */
export function AppNav() {
  const sPath = usePathname();
  const bTimer = sPath === "/";
  const bUnseenUpdate = useUnseenUpdate();
  /** A race goes on while another tab is open. */
  const bRaceTurn = useSyncExternalStore(subscribeTimerRace, isRaceTurn, () => false) && !bTimer;
  const [bQuickSwitch, setQuickSwitch] = useState(false);
  // A route change (Android back gesture, a link) closes the quick switch; it would stay open over the new page.
  const [sQuickSwitchPath, setQuickSwitchPath] = useState(sPath);
  if (sQuickSwitchPath !== sPath) {
    setQuickSwitchPath(sPath);
    setQuickSwitch(false);
  }
  const sessionsPress = useLongPress(() => setQuickSwitch(true), () => undefined, N_QUICK_SWITCH_MS);
  const closeQuickSwitch = useCallback(() => setQuickSwitch(false), []);
  return (
    <>
      <nav
        aria-label="Main"
        data-timer={bTimer ? "" : undefined}
        className="app-nav fixed inset-x-4 bottom-[env(safe-area-inset-bottom)] z-30 flex h-[50px] rounded-xl bg-surface data-timer:bg-bg md:inset-x-auto md:top-4 md:bottom-4 md:left-4 md:h-auto md:w-[50px] md:flex-col md:justify-center"
      >
        {A_ITEMS.map(({ sHref, sLabel, Icon }) => {
          // Tools, Export and Import are opened from the Sessions tab and belong to it.
          const bActive = sHref === "/" ? bTimer : sPath.startsWith(sHref) || (sHref === "/sessions" && ["/tools", "/export", "/import"].some((s) => sPath.startsWith(s))) || (sHref === "/settings" && sPath.startsWith("/admin"));
          return (
            <Link
              key={sHref}
              href={sHref}
              aria-label={sHref === "/settings" && bUnseenUpdate ? "Settings, new updates" : sHref === "/" && bRaceTurn ? "Timer, your turn in the race" : sLabel}
              title={sLabel}
              aria-current={bActive ? "page" : undefined}
              // The finger that opened the quick switch keeps sending moves (no panning, no link drag).
              draggable={sHref === "/sessions" ? false : undefined}
              className={`relative ${sHref === "/sessions" ? "touch-none" : ""} flex flex-1 items-center justify-center text-fg [-webkit-touch-callout:none] select-none md:h-16 md:flex-none`}
              {...(sHref === "/sessions" ? sessionsPress : {})}
              onClick={(e) => {
                if (sHref === "/sessions") sessionsPress.onClick(e);
                // The Settings tab inside a settings group returns to the cards (as in CubeTime); the router ignores the hash.
                if (sHref !== "/settings" || sPath !== "/settings" || window.location.hash === "") return;
                e.preventDefault();
                closeGroup();
              }}
            >
              <Icon bFilled={bActive} />
              {((sHref === "/settings" && bUnseenUpdate) || (sHref === "/" && bRaceTurn)) && (
                <span
                  data-testid={sHref === "/" ? "nav-race-dot" : "nav-updates-dot"}
                  className={`absolute top-[calc(50%-16px)] left-[calc(50%+8px)] h-2.5 w-2.5 rounded-full bg-holding ring-2 ${bTimer ? "ring-bg" : "ring-surface"}`}
                />
              )}
              {bActive && (
                <span
                  aria-hidden="true"
                  className={`nav-capsule absolute bottom-1 h-[2.25px] w-8 rounded-full md:right-0.5 md:bottom-auto md:h-8 md:w-[2.25px] ${
                    bTimer ? "bg-linear-to-br from-gradient-from to-gradient-to" : "bg-fg"
                  }`}
                />
              )}
            </Link>
          );
        })}
      </nav>
      <SessionQuickSwitch bOpen={bQuickSwitch} onClose={closeQuickSwitch} />
    </>
  );
}
