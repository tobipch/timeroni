"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentType, SVGProps } from "react";
import { ChartIcon, GearIcon, HourglassIcon, ListIcon, TimerIcon } from "@/components/Icons";

const A_ITEMS: { sHref: string; sLabel: string; Icon: ComponentType<SVGProps<SVGSVGElement>> }[] = [
  { sHref: "/", sLabel: "Timer", Icon: TimerIcon },
  { sHref: "/times", sLabel: "Times", Icon: HourglassIcon },
  { sHref: "/stats", sLabel: "Stats", Icon: ChartIcon },
  { sHref: "/sessions", sLabel: "Sessions", Icon: ListIcon },
  { sHref: "/settings", sLabel: "Settings", Icon: GearIcon },
];

/** Icon tab bar: bottom on phones, left on wide screens. Hidden during a solve. */
export function AppNav() {
  const sPath = usePathname();
  return (
    <nav
      aria-label="Main"
      className="app-nav fixed inset-x-0 bottom-0 z-30 flex h-[calc(56px+env(safe-area-inset-bottom))] bg-bg pb-[env(safe-area-inset-bottom)] md:inset-y-0 md:right-auto md:left-0 md:h-auto md:w-20 md:flex-col md:pt-4 md:pb-0"
    >
      {A_ITEMS.map(({ sHref, sLabel, Icon }) => {
        const bActive = sHref === "/" ? sPath === "/" : sPath.startsWith(sHref);
        return (
          <Link
            key={sHref}
            href={sHref}
            aria-label={sLabel}
            title={sLabel}
            aria-current={bActive ? "page" : undefined}
            className="group relative flex flex-1 items-center justify-center text-muted aria-[current=page]:text-fg md:h-16 md:flex-none"
          >
            <Icon />
            <span className="absolute bottom-1.5 h-1 w-7 rounded-full bg-accent opacity-0 transition-opacity duration-150 group-aria-[current=page]:opacity-100 md:right-1.5 md:bottom-auto md:h-7 md:w-1" />
          </Link>
        );
      })}
    </nav>
  );
}
