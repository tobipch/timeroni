"use client";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { CloseIcon, DownloadIcon } from "@/components/Icons";
import { getInstallState, getInstallTarget, getServerInstallState, getServerInstallTarget, promptInstall, subscribeInstall } from "@/lib/platform/install";
import { chromeIntentUrl, isHintDue, snoozeHint, type HintSnooze, type InstallTarget } from "@/lib/platform/installTarget";
import { getServerSettings, getSettings, subscribeSettings, updateSettings } from "@/lib/settings/settings";
import { InstallGuide } from "./InstallGuide";

const noop = () => () => undefined;

export function useInstallTarget(): InstallTarget {
  return useSyncExternalStore(noop, getInstallTarget, getServerInstallTarget);
}

export function useInstallState() {
  return useSyncExternalStore(subscribeInstall, getInstallState, getServerInstallState);
}

/** Banner texts per target; null where no banner is shown (installed, computers). */
function bannerText(target: InstallTarget, bCanPrompt: boolean): { sTitle: string; sSub: string; sButton: string } | null {
  switch (target.kind) {
    // Without the browser's install event Chrome either has installed it already or can't yet: no banner.
    case "android-chrome":
      return bCanPrompt ? { sTitle: "Install Timeroni", sSub: "Opens like an app, works offline.", sButton: "Install" } : null;
    case "android-other":
      return { sTitle: "Install as an app", sSub: "Only works in Chrome", sButton: "Open in Chrome" };
    case "ios-safari":
    case "ios-browser":
      return { sTitle: "Add to Home Screen", sSub: "Works offline, keeps your solves safe.", sButton: "Show how" };
    case "ios-inapp":
      return { sTitle: "Open in Safari", sSub: "To add Timeroni to your Home Screen.", sButton: "Show how" };
    default:
      return null;
  }
}

/** Stores the next snooze step; returns the time it was taken at. */
function snoozeNow(snooze: HintSnooze): number {
  const nNow = Date.now();
  const next = snoozeHint(snooze, nNow);
  updateSettings({ nInstallHintDismissals: next.nDismissals, nInstallHintHiddenUntil: next.nHiddenUntil });
  return nNow;
}

export const S_BANNER =
  "app-banners fixed inset-x-3 bottom-[calc(66px+env(safe-area-inset-bottom))] z-[28] mx-auto flex max-w-xl items-center gap-3 rounded-[14px] border border-surface-2 bg-surface py-3 pr-2 pl-3.5 text-sm shadow-lg";
export const S_BUTTON = "flex shrink-0 items-center gap-1.5 rounded-lg bg-accent px-3 py-2 font-semibold whitespace-nowrap text-white";

/**
 * Install banner on the timer screen, per device and browser: Android Chrome opens Chrome's install
 * dialog, other Android browsers open Chrome, iPhone / iPad show the Home Screen steps. X snoozes it
 * (5 min, 1 h, 1 d, 3 d, 7 d, 30 d, then never). It sits below the session quick switch (z-29 / z-31)
 * and the tab bar, so a long press on the Sessions tab is never covered by it (iPhone report).
 */
export function InstallHint() {
  const sPath = usePathname();
  const settings = useSyncExternalStore(subscribeSettings, getSettings, getServerSettings);
  const target = useInstallTarget();
  const install = useInstallState();
  const [bGuide, setGuide] = useState(false);
  const [bDoneClosed, setDoneClosed] = useState(false);
  const [nNow, setNow] = useState(() => Date.now());
  const nHiddenUntil = settings.nInstallHintHiddenUntil;
  // The shell stays mounted: bring the banner back when a short snooze ends (5 min, 1 h, ...).
  useEffect(() => {
    const nWait = nHiddenUntil - Date.now();
    if (nWait <= 0 || nWait > 2 ** 31 - 1) return;
    const id = window.setTimeout(() => setNow(Date.now()), nWait);
    return () => window.clearTimeout(id);
  }, [nHiddenUntil]);

  if (sPath !== "/") return null;
  const elClose = (onClick: () => void) => (
    <button type="button" aria-label="Dismiss" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted" onClick={onClick}>
      <CloseIcon />
    </button>
  );
  if (install.bInstalledNow) {
    if (bDoneClosed) return null;
    return (
      <div role="status" data-testid="install-hint" className={S_BANNER}>
        <span className="flex-1">
          <b className="block font-semibold">Timeroni is installed</b>
          <span className="text-muted">Open it from your home screen.</span>
        </span>
        {elClose(() => setDoneClosed(true))}
      </div>
    );
  }
  const text = bannerText(target, install.bCanPrompt);
  const snooze = { nDismissals: settings.nInstallHintDismissals, nHiddenUntil };
  if (!text || !isHintDue(snooze, nNow)) return <InstallGuide target={target} bOpen={bGuide} onClose={() => setGuide(false)} />;

  const dismiss = () => setNow(snoozeNow(snooze));
  const act = () => {
    if (target.kind === "android-chrome") void promptInstall();
    else setGuide(true);
  };
  return (
    <>
      <div role="status" data-testid="install-hint" className={S_BANNER}>
        <button type="button" className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={act}>
          <span className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[10px] bg-accent text-white">
            <DownloadIcon width="20" height="20" />
          </span>
          <span className="min-w-0 flex-1 leading-snug">
            <b className="block font-semibold">{text.sTitle}</b>
            <span className="text-[13px] text-muted">{text.sSub}</span>
          </span>
        </button>
        {target.kind === "android-other" ? (
          <a className={S_BUTTON} href={chromeIntentUrl(window.location.host)}>
            {text.sButton}
          </a>
        ) : (
          <button type="button" className={S_BUTTON} onClick={act}>
            {text.sButton}
          </button>
        )}
        {elClose(dismiss)}
      </div>
      <InstallGuide target={target} bOpen={bGuide} onClose={() => setGuide(false)} />
    </>
  );
}
