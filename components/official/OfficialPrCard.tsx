"use client";
import dynamic from "next/dynamic";
import { useMemo, useState, useSyncExternalStore } from "react";
import { dateText, eventName, keyDate } from "@/components/account/parts";
import { RecordCrown } from "@/components/timer/RecordCrown";
import type { Session, Solve } from "@/lib/db/schema";
import { recentPrs, useOfficialPrs } from "@/lib/official/client";
import { prNews } from "@/lib/official/practice";
import { getAccount, getServerAccount, subscribeAccount } from "@/lib/sync/client";

const OfficialPrDialog = dynamic(() => import("./OfficialPrDialog").then((m) => m.OfficialPrDialog), { ssr: false });

/** The congratulation again on the account page, for a month after the competition. */
export function OfficialPrCard({ aSolves, aSessions, nDayStartHour, nNow }: { aSolves: readonly Solve[]; aSessions: readonly Session[]; nDayStartHour: number; nNow: number }) {
  const account = useSyncExternalStore(subscribeAccount, getAccount, getServerAccount);
  const stash = useOfficialPrs(account.status === "ready" ? account.user?.wcaId : null);
  const [bOpen, setOpen] = useState(false);
  const aNews = useMemo(() => prNews(recentPrs(stash, nNow), aSolves, aSessions, nDayStartHour), [stash, aSolves, aSessions, nDayStartHour, nNow]);
  const [first] = aNews;
  if (!first) return null;
  const aEvents = [...new Set(aNews.map((n) => eventName(n.event)))];
  return (
    <>
      <button type="button" className="flex w-full items-center gap-4 rounded-2xl bg-[#7427a3] p-4 text-left text-white" data-testid="official-pr-card" onClick={() => setOpen(true)}>
        <RecordCrown tier="pr" nWidth={48} nTagPx={13} sClassName="shrink-0" />
        <span className="min-w-0">
          <b className="block text-xl leading-tight font-bold">New official PR: {aEvents.join(", ")}</b>
          <span className="mt-1 block text-[15px]">
            {first.sCompetition}, {dateText(keyDate(first.sEnd))}. See how you practised for it.
          </span>
        </span>
      </button>
      {bOpen && <OfficialPrDialog aNews={aNews} sDone="Done" onClose={() => setOpen(false)} />}
    </>
  );
}
