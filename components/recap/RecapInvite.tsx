"use client";
import { useEffect, useRef, useState } from "react";
import { CloseIcon } from "@/components/Icons";
import { getDataStore } from "@/lib/data/client";
import { useRecords } from "@/lib/records/client";
import { markInviteSeen } from "@/lib/recap/invite";
import { buildRecap, type Recap } from "@/lib/recap/recap";
import { getSettings } from "@/lib/settings/settings";
import { CoverArt, S_COVER_BOX } from "./recapCards";
import { RecapStory } from "./RecapStory";

/** "Your early days are ready": opens the story, or leaves it on the account page. */
export function RecapInvite({ canOpen, onClose }: { canOpen: () => boolean; onClose: () => void }) {
  const records = useRecords();
  const elDialog = useRef<HTMLDialogElement>(null);
  const [recap, setRecap] = useState<Recap | null>(null);
  const [bStory, setStory] = useState(false);
  // Records that are known when it opens; later ones would exchange the cards while they are read.
  const recordsRef = useRef(records);
  useEffect(() => {
    recordsRef.current = records;
  }, [records]);

  useEffect(() => {
    let bCurrent = true;
    const store = getDataStore();
    store
      .getAllSolves()
      .then((aSolves) => {
        if (!bCurrent) return;
        const next = buildRecap(aSolves, store.getSnapshot().sessions, getSettings().nDayStartHour, Date.now(), recordsRef.current);
        // Too few solves (yet), or an attempt was started meanwhile: the next start asks again.
        if (next && canOpen()) setRecap(next);
        else onClose();
      })
      .catch((error: unknown) => {
        store.logError("Recap", String(error));
        if (bCurrent) onClose();
      });
    return () => {
      bCurrent = false;
    };
  }, [canOpen, onClose]);

  useEffect(() => {
    const el = elDialog.current;
    if (!recap || !el || el.open) return;
    el.showModal();
    // As in Modal: no focus ring on the X.
    el.focus();
    markInviteSeen();
  }, [recap]);

  if (!recap) return null;
  if (bStory) return <RecapStory recap={recap} onClose={onClose} />;
  const close = () => elDialog.current?.close();
  return (
    <dialog
      ref={elDialog}
      aria-labelledby="recap-title"
      tabIndex={-1}
      data-testid="recap-invite"
      className="m-auto max-h-[94dvh] w-[min(92vw,26rem)] overflow-y-auto rounded-[20px] bg-[#1c58cc] p-0 text-white outline-none"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <button type="button" aria-label="Close" className="absolute top-2.5 right-2.5 flex h-11 w-11 items-center justify-center rounded-full bg-black/25" onClick={close}>
        <CloseIcon />
      </button>
      <div className="px-6 pt-6 pb-6">
        <h2 id="recap-title" className="pr-12 text-[32px] leading-tight font-extrabold">
          Your early days are ready
        </h2>
        <p className="mt-2 text-[17px]">Your first weeks with Timeroni as a short story, made of your own solves.</p>
        <svg viewBox={S_COVER_BOX} className="my-4 h-[min(36dvh,280px)] w-full" aria-hidden="true">
          <CoverArt recap={recap} />
        </svg>
        <button type="button" className="h-12 w-full rounded-xl bg-[#ffd60a] font-bold text-[#1c1700]" onClick={() => setStory(true)}>
          Open the story
        </button>
        <button type="button" className="mt-2 h-11 w-full rounded-xl font-semibold" onClick={close}>
          Later, on the account page
        </button>
      </div>
    </dialog>
  );
}
