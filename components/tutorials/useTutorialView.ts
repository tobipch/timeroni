"use client";
import { useSyncExternalStore } from "react";
import { getServerSettings, getSettings, subscribeSettings } from "@/lib/settings/settings";
import { getAccount, getServerAccount, subscribeAccount } from "@/lib/sync/client";

/** What the tutorials adapt to: inspection and sync cards, and the "Times Displayed To" setting. */
export function useTutorialView(): { bInspection: boolean; bSignedIn: boolean; nDp: 2 | 3 } {
  const settings = useSyncExternalStore(subscribeSettings, getSettings, getServerSettings);
  const account = useSyncExternalStore(subscribeAccount, getAccount, getServerAccount);
  return { bInspection: settings.bInspection, bSignedIn: account.status === "ready" && account.user !== null, nDp: settings.nTimesDp };
}
