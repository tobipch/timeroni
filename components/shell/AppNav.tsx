"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const A_ITEMS = [
  { sHref: "/", sLabel: "Timer" },
  { sHref: "/times", sLabel: "Times" },
  { sHref: "/stats", sLabel: "Stats" },
  { sHref: "/settings", sLabel: "Settings" },
] as const;

/** Bottom navigation on phones, side navigation on wide screens. Hidden during a solve. */
export function AppNav() {
  const sPath = usePathname();
  return (
    <nav
      aria-label="Main"
      className="app-nav fixed inset-x-0 bottom-0 z-30 flex h-[calc(56px+env(safe-area-inset-bottom))] border-t border-surface-2 bg-bg pb-[env(safe-area-inset-bottom)] md:inset-y-0 md:right-auto md:left-0 md:h-auto md:w-20 md:flex-col md:border-t-0 md:border-r md:pt-4 md:pb-0"
    >
      {A_ITEMS.map((item) => {
        const bActive = item.sHref === "/" ? sPath === "/" : sPath.startsWith(item.sHref);
        return (
          <Link
            key={item.sHref}
            href={item.sHref}
            aria-current={bActive ? "page" : undefined}
            className="flex flex-1 items-center justify-center text-sm text-muted aria-[current=page]:font-semibold aria-[current=page]:text-accent md:h-16 md:flex-none"
          >
            {item.sLabel}
          </Link>
        );
      })}
    </nav>
  );
}
