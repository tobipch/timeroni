"use client";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { getServerSettings, getSettings, subscribeSettings, updateSettings } from "@/lib/settings/settings";

function isIos(): boolean {
  const sUa = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(sUa) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function isStandalone(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || window.matchMedia("(display-mode: standalone)").matches;
}

const noop = () => () => undefined;

/**
 * iOS may evict website data of non-installed web apps; installing keeps solves safe.
 * Shown only on the timer screen. It sits below the session quick switch (z-29 / z-31) and the tab bar,
 * so a long press on the Sessions tab is never covered by it (iPhone report: "New" could not be tapped).
 */
export function InstallHint() {
  const sPath = usePathname();
  const settings = useSyncExternalStore(subscribeSettings, getSettings, getServerSettings);
  const bRelevant = useSyncExternalStore(noop, () => isIos() && !isStandalone(), () => false);
  if (sPath !== "/" || !bRelevant || settings.bInstallHintDismissed) return null;
  return (
    <div
      role="status"
      data-testid="install-hint"
      className="app-banners fixed inset-x-3 bottom-[calc(58px+env(safe-area-inset-bottom))] z-[28] mx-auto flex max-w-xl items-center gap-3 rounded-xl bg-surface-2 px-4 py-3 text-sm shadow-lg"
    >
      <span className="flex-1">Add Timeroni to your Home Screen (Share, Add to Home Screen) so your data stays safe.</span>
      <button type="button" className="rounded-md px-2 py-1 text-muted" onClick={() => updateSettings({ bInstallHintDismissed: true })}>
        Dismiss
      </button>
    </div>
  );
}
