"use client";
import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import type { Session, Solve } from "@/lib/db/schema";
import { useRecords } from "@/lib/records/client";
import { isRecapOut } from "@/lib/recap/invite";
import { buildRecap } from "@/lib/recap/recap";
import { CoverArt, S_COVER_BOX } from "./recapCards";
import { countText } from "./recapText";

const RecapStory = dynamic(() => import("./RecapStory").then((m) => m.RecapStory), { ssr: false });

/** The recap on the account page, from 31 December 2026 on, for everyone with solves in the early days. */
export function RecapCard({ aSolves, aSessions, nDayStartHour, nNow }: { aSolves: readonly Solve[]; aSessions: readonly Session[]; nDayStartHour: number; nNow: number }) {
  const records = useRecords();
  const [bOpen, setOpen] = useState(false);
  const recap = useMemo(() => (isRecapOut(nNow) ? buildRecap(aSolves, aSessions, nDayStartHour, nNow, records) : null), [aSolves, aSessions, nDayStartHour, nNow, records]);
  if (!recap) return null;
  return (
    <>
      <button type="button" className="grid w-full grid-cols-[1fr_104px] items-center gap-3 overflow-hidden rounded-2xl bg-[#1c58cc] p-4 text-left text-white" data-testid="recap-card" onClick={() => setOpen(true)}>
        <span className="min-w-0">
          <b className="block text-xl leading-tight font-bold">Your early days</b>
          <span className="mt-1 block text-[15px]">{countText(recap.nCount, "solve")} from your first weeks, as a short story.</span>
          <span className="mt-3 inline-flex min-h-10 items-center rounded-xl bg-[#ffd60a] px-4 font-semibold text-[#1c1700]">Open the story</span>
        </span>
        <svg viewBox={S_COVER_BOX} className="h-32 w-full overflow-visible" aria-hidden="true">
          <CoverArt recap={recap} />
        </svg>
      </button>
      {bOpen && <RecapStory recap={recap} onClose={() => setOpen(false)} />}
    </>
  );
}
