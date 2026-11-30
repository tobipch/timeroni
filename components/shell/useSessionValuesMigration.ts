"use client";
import { useEffect, useSyncExternalStore } from "react";
import { useData } from "@/lib/data/client";
import { getServerSettings, getSettings, sessionValuesToGlobal, subscribeSettings, updateSettings } from "@/lib/settings/settings";

/**
 * Hold time, inspection and manual entry used to be per session; as in CubeTime they are global now.
 * Once, the active session's values become the global ones, so nothing changes for the user.
 */
export function useSessionValuesMigration() {
  const session = useData().activeSession;
  const bMigrated = useSyncExternalStore(subscribeSettings, getSettings, getServerSettings).bSessionValuesMigrated;
  useEffect(() => {
    if (!session || bMigrated) return;
    updateSettings(sessionValuesToGlobal(session.settings));
  }, [session, bMigrated]);
}
