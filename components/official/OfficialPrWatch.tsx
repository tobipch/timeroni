"use client";
import { useCallback, useEffect, useState } from "react";
import { isTimerIdle } from "@/components/christmas/ChristmasGate";
import { getDataStore } from "@/lib/data/client";
import { markPrsSeen, refreshOfficialPrs, unseenPrs, useOfficialPrs } from "@/lib/official/client";
import { prNews, type PrNews } from "@/lib/official/practice";
import { useRecords } from "@/lib/records/client";
import { getSettings } from "@/lib/settings/settings";
import { OfficialPrDialog } from "./OfficialPrDialog";

const N_CHECK_MS = 1000;

/** Asks for new official PRs when the known ones changed, and shows those of practised events while the timer waits. */
export function OfficialPrWatch({ sWcaId }: { sWcaId: string }) {
  const personal = useRecords()?.personal;
  const stash = useOfficialPrs(sWcaId);
  const [aNews, setNews] = useState<PrNews[] | null>(null);

  useEffect(() => {
    if (personal) void refreshOfficialPrs(sWcaId, personal);
  }, [sWcaId, personal]);

  useEffect(() => {
    if (aNews || unseenPrs(stash, Date.now()).length === 0) return;
    const store = getDataStore();
    let bCurrent = true;
    const id = window.setInterval(() => {
      const { status, bSolvesComplete, sessions } = store.getSnapshot();
      if (status !== "ready" || !bSolvesComplete || !isTimerIdle()) return;
      window.clearInterval(id);
      store
        .getAllSolves()
        .then((aSolves) => {
          // An attempt was started meanwhile: the next visit of the timer asks again.
          if (!bCurrent || !isTimerIdle()) return;
          const a = prNews(unseenPrs(stash, Date.now()), aSolves, sessions, getSettings().nDayStartHour);
          // Without practice nothing shows and nothing is marked: the solves may still come from another device.
          if (a.length > 0) setNews(a);
        })
        .catch((error: unknown) => store.logError("Official PRs", String(error)));
    }, N_CHECK_MS);
    return () => {
      bCurrent = false;
      window.clearInterval(id);
    };
  }, [stash, aNews]);

  const onOpen = useCallback(() => markPrsSeen(aNews?.flatMap((n) => n.aPrs) ?? []), [aNews]);
  const onClose = useCallback(() => setNews(null), []);
  return aNews && <OfficialPrDialog aNews={aNews} sDone="Back to cubing" onOpen={onOpen} onClose={onClose} />;
}
