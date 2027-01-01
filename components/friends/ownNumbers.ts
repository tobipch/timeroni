"use client";
import { useEffect, useState } from "react";
import { getDataStore } from "@/lib/data/client";
import { friendNumbers } from "@/lib/friends/numbers";
import type { Numbers } from "@/lib/friends/protocol";
import type { Sharing } from "@/lib/friends/sharing";
import type { RegionRecords } from "@/lib/records/records";
import { useRecords } from "@/lib/records/client";
import { getSettings } from "@/lib/settings/settings";

/** Worked out on this device from every stored solve; without the sessions that stay private. */
export async function readNumbers(sharing: Sharing, records: RegionRecords | null): Promise<Numbers> {
  const store = getDataStore();
  const aSolves = await store.getAllSolves();
  return friendNumbers(aSolves, store.getSnapshot().sessions, { sharing, official: records?.personal ?? undefined, nDayStartHour: getSettings().nDayStartHour, nNow: Date.now() });
}

/** The own numbers beside the friends' ones; null while they are being worked out. */
export function useOwnNumbers({ aPrivate, aShared }: Sharing): Numbers | null {
  const records = useRecords();
  const sSharing = JSON.stringify({ aPrivate, aShared });
  const [numbers, setNumbers] = useState<Numbers | null>(null);
  useEffect(() => {
    let bCancelled = false;
    readNumbers(JSON.parse(sSharing) as Sharing, records).then(
      (next) => {
        if (!bCancelled) setNumbers(next);
      },
      (cause: unknown) => getDataStore().logError("Friends numbers", String(cause)),
    );
    return () => {
      bCancelled = true;
    };
  }, [sSharing, records]);
  return numbers;
}
