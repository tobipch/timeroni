"use client";
import { useSyncExternalStore } from "react";
import { getDataStore } from "@/lib/data/client";
import { firstUseAt, getSeenUpdate, isNewUpdate, S_LATEST_UPDATE, subscribeSeenUpdate } from "@/lib/updates/seen";

function subscribe(listener: () => void): () => void {
  const offData = getDataStore().subscribe(listener);
  const offSeen = subscribeSeenUpdate(listener);
  return () => {
    offData();
    offSeen();
  };
}

const getUnseen = () => isNewUpdate(S_LATEST_UPDATE, getSeenUpdate(), firstUseAt(getDataStore().getSnapshot()));

/** Is there an update this device has not seen? A boolean, so the tab bar does not render again after every solve. */
export function useUnseenUpdate(): boolean {
  return useSyncExternalStore(subscribe, getUnseen, () => false);
}
