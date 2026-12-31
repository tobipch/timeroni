"use client";
import { useMemo, useState } from "react";
import { TierFlames } from "@/components/TierFlames";
import type { Solve } from "@/lib/db/schema";
import { A_STREAK_TIER_NAMES, currentStreak, streakTier } from "@/lib/stats/streak";
import { usePrecision } from "@/lib/settings/settings";
import { precisionFor } from "@/lib/stats/format";
import { formatMs } from "@/lib/timer/time";

/**
 * Streak badge (tester idea, user choices "A" and then variant 2): from 3 green solves in a row (BLD:
 * successes) a small badge floats above the bars, right; a new tier every 3: 1, 2, 3 flames, then a
 * frame of bronze, silver, gold, platinum, emerald, ruby and diamond (30+, with a sparkle). It pops when
 * a tier is reached; a tap shows what it counts. It never moves the layout (absolute, above the bars).
 */
export function StreakBadge({ solves, bBld }: { solves: readonly Solve[]; bBld: boolean }) {
  const nDp = precisionFor(solves[0]?.event, usePrecision());
  const [bExplain, setExplain] = useState(false);
  const { nLength: nStreak, nMeanMs } = useMemo(() => currentStreak(solves, bBld), [solves, bBld]);
  const nTier = streakTier(nStreak);
  if (nTier === 0) return null;
  const sTier = A_STREAK_TIER_NAMES[nTier] ?? "";
  const sWhat = nMeanMs === null ? `${nStreak} successes in a row` : `${nStreak} in a row under ${formatMs(Math.round(nMeanMs), nDp)}, your mean at the start`;
  return (
    <button
      // A new tier remounts the badge, so its pop animation plays again.
      key={nTier}
      type="button"
      aria-label={`Streak: ${sWhat} (${sTier})`}
      title={sTier}
      className={`streak streak-t${nTier} pointer-events-auto absolute right-0 bottom-full mb-2 flex items-center gap-1 rounded-full px-2.5 py-1 font-mono text-[15px] leading-none font-extrabold`}
      data-testid="streak-badge"
      data-tier={nTier}
      onClick={() => setExplain(!bExplain)}
    >
      {bExplain ? <span className="font-sans text-[12px] font-semibold">{sWhat}</span> : <span className="tabular-nums">{nStreak}</span>}
      <TierFlames nTier={nTier} sIdPrefix="flame" />
    </button>
  );
}
