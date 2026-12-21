"use client";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { CloseIcon, SlidersIcon } from "@/components/Icons";
import { markOpenedFromPage } from "@/components/settings/settingsGroup";
import { isHintDue, snoozeHint } from "@/lib/platform/installTarget";
import { getServerSettings, getSettings, subscribeSettings, updateSettings } from "@/lib/settings/settings";
import { getServerTutorialProgress, getTutorialProgress, subscribeTutorialProgress } from "@/lib/tutorials/progress";
import { S_BANNER, S_BUTTON, useInstallTarget } from "./InstallHint";

/**
 * Setup banner on the timer screen of the installed app (user request 2026-12-21): until the Setup was
 * opened once. It opens nothing by itself; X snoozes it like the install banner (5 min ... 30 d, then never).
 */
export function SetupHint() {
  const sPath = usePathname();
  const router = useRouter();
  const target = useInstallTarget();
  const settings = useSyncExternalStore(subscribeSettings, getSettings, getServerSettings);
  const progress = useSyncExternalStore(subscribeTutorialProgress, getTutorialProgress, getServerTutorialProgress);
  const [nNow, setNow] = useState(() => Date.now());
  const nHiddenUntil = settings.nSetupHintHiddenUntil;
  useEffect(() => {
    const nWait = nHiddenUntil - Date.now();
    if (nWait <= 0 || nWait > 2 ** 31 - 1) return;
    const id = window.setTimeout(() => setNow(Date.now()), nWait);
    return () => window.clearTimeout(id);
  }, [nHiddenUntil]);

  const snooze = { nDismissals: settings.nSetupHintDismissals, nHiddenUntil };
  if (sPath !== "/" || target.kind !== "installed" || (progress.setup ?? 0) > 0 || !isHintDue(snooze, nNow)) return null;

  const open = () => {
    markOpenedFromPage();
    router.push("/settings#tutorial-setup");
  };
  const dismiss = () => {
    const nTaken = Date.now();
    const next = snoozeHint(snooze, nTaken);
    updateSettings({ nSetupHintDismissals: next.nDismissals, nSetupHintHiddenUntil: next.nHiddenUntil });
    setNow(nTaken);
  };
  return (
    <div role="status" data-testid="setup-hint" className={S_BANNER}>
      <button type="button" className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={open}>
        <span className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[10px] bg-accent text-white">
          <SlidersIcon width="20" height="20" />
        </span>
        <span className="min-w-0 flex-1 leading-snug">
          <b className="block font-semibold">Set up Timeroni to your liking</b>
          <span className="text-[13px] text-muted">Takes about 1 minute.</span>
        </span>
      </button>
      <button type="button" className={S_BUTTON} onClick={open}>
        Start
      </button>
      <button type="button" aria-label="Dismiss" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted" onClick={dismiss}>
        <CloseIcon />
      </button>
    </div>
  );
}
