import { TierFlames } from "@/components/TierFlames";
import type { StreakRecord } from "@/lib/stats/overview";
import { A_STREAK_TIER_NAMES, N_STREAK_STEP, streakTier } from "@/lib/stats/streak";
import { Card, countText, dateText, eventName } from "./parts";

const A_TIERS = A_STREAK_TIER_NAMES.slice(1).map((sName, i) => ({ nTier: i + 1, sName }));

/** "3x3" sessions are often named after their event: no "3x3 in 3x3". */
const whereText = (s: StreakRecord) => `${!s.sSession || s.sSession === eventName(s.event) ? eventName(s.event) : `${eventName(s.event)} in ${s.sSession}`}, ${dateText(new Date(s.nAt))}`;

/**
 * The longest flames of the streak badge above the timer (user request 2026-12-26): solves in a row faster
 * than the session mean, with the ten tiers reached so far; BLD successes in a row below.
 */
export function FlameCard({ flames, bldFlames }: { flames: StreakRecord | null; bldFlames: StreakRecord | null }) {
  const nTier = streakTier(flames?.nLength ?? 0);
  const nNext = (nTier + 1) * N_STREAK_STEP;
  return (
    <Card sTitle="Longest flame streak" bWide sTestId="account-flames">
      {flames && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <span className={`flex items-center gap-2.5 rounded-full px-5 py-2.5 font-mono text-[40px] leading-none font-extrabold tabular-nums ${nTier > 0 ? `streak streak-t${nTier}` : "bg-surface-2"}`}>
            <span data-testid="account-flame-count">{flames.nLength}</span>
            {nTier > 0 && (
              <span className="flex gap-1.5 [&_svg]:h-8 [&_svg]:w-7">
                <TierFlames nTier={nTier} sIdPrefix="account-flame" />
              </span>
            )}
          </span>
          <p className="min-w-0 flex-1 basis-52 text-[15px]">
            <b className="block text-[17px]">{countText(flames.nLength, "solve")} in a row faster than the session mean</b>
            <span className="text-muted">{whereText(flames)}</span>
          </p>
        </div>
      )}
      {flames && (
        <>
          <ol className="mt-4 grid grid-cols-10 gap-1" aria-label="Tiers">
            {A_TIERS.map((t) => (
              <li
                key={t.nTier}
                title={t.sName}
                aria-label={`${t.sName}, from ${t.nTier * N_STREAK_STEP}: ${t.nTier <= nTier ? "reached" : "not reached"}`}
                className={`rounded-md py-1.5 text-center font-mono text-[13px] leading-none font-bold ${t.nTier <= nTier ? `streak-t${t.nTier}` : "bg-surface-2 text-muted"}`}
                style={{ boxShadow: "none" }}
              >
                {t.nTier * N_STREAK_STEP}
              </li>
            ))}
          </ol>
          <p className="mt-2 text-sm text-muted">
            {nTier === 0 ? "The flames start at 3 in a row." : nTier === A_TIERS.length ? "Diamond: the highest tier there is." : `Best tier: ${A_STREAK_TIER_NAMES[nTier]}. Next: ${A_STREAK_TIER_NAMES[nTier + 1]} from ${nNext} in a row.`}
          </p>
        </>
      )}
      {bldFlames && (
        <p className={`text-[15px] ${flames ? "mt-3" : ""}`} data-testid="account-flames-bld">
          Blindfolded: <b>{bldFlames.nLength === 1 ? "1 success" : `${bldFlames.nLength} successes`} in a row</b> <span className="text-muted">({whereText(bldFlames)})</span>
        </p>
      )}
    </Card>
  );
}
