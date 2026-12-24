"use client";
import type { OldScramble } from "@/lib/scramble/oldScrambles";
import { formatMs, truncateSingle, type Precision } from "@/lib/timer/time";

function longDate(nMs: number): string {
  return new Date(nMs).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
}

/** The quiet line under the time when the old solve was faster. */
export function OldScrambleLine({ old, nDp }: { old: OldScramble; nDp: Precision }) {
  return (
    <p className="hide-when-active text-center text-[15px] text-muted [@media(max-height:620px)]:hidden" data-testid="old-scramble-line">
      You&apos;ve had this scramble before: <span className="whitespace-nowrap"><span className="font-mono text-fg">{formatMs(old.nOldMs, nDp)}</span> on {longDate(old.nOldAt)}</span>
    </p>
  );
}

/** "Congrats, you improved!" over the bottom cards of the timer (user request); a tap or the next solve closes it. */
export function OldScrambleCard({ old, nDp, onClose }: { old: OldScramble; nDp: Precision; onClose: () => void }) {
  const aRows = [
    { sLabel: longDate(old.nOldAt), nMs: old.nOldMs, sBar: "bg-muted/35" },
    { sLabel: "Today", nMs: old.nNewMs, sBar: "bg-ready" },
  ];
  // The difference of the shown times, so that the three numbers add up.
  const nStep = nDp === 2 ? 10 : 1;
  const shown = (n: number) => Math.floor(truncateSingle(n) / nStep) * nStep;
  return (
    <button
      type="button"
      data-testid="old-scramble-card"
      className="hide-when-active rise-in fixed inset-x-4 bottom-[calc(env(safe-area-inset-bottom)+66px)] z-30 mx-auto flex max-w-[420px] md:bottom-6 flex-col gap-3 rounded-2xl border border-black/10 bg-surface p-5 text-left shadow-xl dark:border-white/10"
      onClick={onClose}
    >
      <span role="status">
        <b className="block text-[22px] leading-tight">Congrats, you improved!</b>
        <span className="mt-1 block text-[15px] text-muted">You&apos;ve had this scramble before.</span>
      </span>
      <span className="grid w-full grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-2.5">
        {aRows.map((row) => (
          <span key={row.sBar} className="contents">
            <span className="text-[15px]">{row.sLabel}</span>
            <span className={`h-5 rounded-md ${row.sBar}`} style={{ width: `${(row.nMs / old.nOldMs) * 100}%` }} aria-hidden="true" />
            <span className="text-right font-mono text-lg font-bold">{formatMs(row.nMs, nDp)}</span>
          </span>
        ))}
      </span>
      <b className="text-[15px] text-fg">{formatMs(shown(old.nOldMs) - shown(old.nNewMs), nDp)} s faster</b>
    </button>
  );
}
