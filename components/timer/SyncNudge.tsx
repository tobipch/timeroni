"use client";
import Link from "next/link";
import { CloudUpIcon } from "@/components/Icons";

/**
 * Sync nudge (approved mock-up "Sync Nudge"): a card at the top of the timer after a new best single,
 * for regular users without an account. No dialog: the timer stays usable; the card is hidden during an
 * attempt (data-phase rule) and removed with the next solve.
 */
export function SyncNudge({ onNotNow, onSyncNow }: { onNotNow: () => void; onSyncNow: () => void }) {
  return (
    <section
      aria-label="Sync suggestion"
      data-testid="sync-nudge"
      className="hide-when-active rise-in fixed top-[calc(env(safe-area-inset-top)+10px)] left-1/2 z-40 flex w-[min(92vw,420px)] -translate-x-1/2 flex-col gap-3 rounded-2xl border border-black/10 bg-surface p-3.5 shadow-lg dark:border-white/10"
    >
      <div className="flex items-start gap-3">
        <span className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full bg-linear-to-br from-gradient-from to-gradient-to text-white">
          <CloudUpIcon />
        </span>
        <div className="min-w-0">
          <p className="font-bold">New best! Keep your solves safe.</p>
          <p className="mt-0.5 text-sm text-muted">Sync them with your WCA account so they survive a lost or new phone.</p>
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" className="h-11 rounded-[10px] bg-surface-2 px-4 font-semibold" onClick={onNotNow}>
          Not now
        </button>
        <Link href="/settings?highlight=sync#general" className="flex h-11 items-center rounded-[10px] bg-accent px-[18px] font-semibold text-white" onClick={onSyncNow}>
          Sync now
        </Link>
      </div>
    </section>
  );
}
