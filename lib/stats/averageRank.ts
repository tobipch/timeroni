import type { Session, Solve } from "@/lib/db/schema";
import { DNF } from "./average";
import { parseStat, sessionStats } from "./customAverages";
import { sessionData } from "./sessionCache";
import { rollingAverage, rollingMean } from "./rolling";
import { N_TOP_RANK_MAX, N_TOP_RANK_MIN_SOLVES, type AverageKey, type SessionStats } from "./summary";

/*
 * "PB n!" badges for averages (user request): places 2-10 of the current AoN / MoN among the session's
 * averages of the same kind. Rolling windows overlap (Ao5 k and k+1 share 4 solves), so averages that are
 * essentially the same are merged ("best overlapping average", approved prototype):
 * - an average only places when it is strictly better than every earlier average it shares a solve with;
 * - its place counts groups, not windows: the earlier averages are taken best first, skipping any that
 *   overlaps one already taken, and the place is 1 + the number taken that are strictly better.
 * Only windows up to 12 (larger ones, e.g. Ao100, keep only the crown), only sessions with 300 solves and
 * at least 50 separate windows (Ao12: 600 solves), and a place shows only once per overlap: an average
 * overlapping an earlier one with the same or a better place gets no badge.
 */

const N_AVERAGE_RANK_MAX_SIZE = 12;
const N_MIN_WINDOWS = 50;

/** Fewest solves before an average of this window can place. */
export function averageRankMinSolves(nSize: number): number {
  return Math.max(N_TOP_RANK_MIN_SOLVES, N_MIN_WINDOWS * nSize);
}

/** Merged place (1-10) of the window ending at nEnd among the earlier ones; null beyond 10, DNF or no value. */
export function averagePlaceAt(aSeries: readonly (number | null)[], nSize: number, nEnd: number): number | null {
  const nValue = aSeries[nEnd];
  if (nValue === null || nValue === undefined || nValue === DNF) return null;
  // Each average taken blocks at most 2N - 1 windows, so more better ones than this always place beyond 10.
  const nCap = N_TOP_RANK_MAX * (2 * nSize - 1);
  const aBetter: number[] = [];
  for (let j = 0; j < nEnd; j++) {
    const nOther = aSeries[j];
    if (nOther === null || nOther === undefined || nOther === DNF) continue;
    if (j > nEnd - nSize && nOther <= nValue) return null;
    if (nOther < nValue) {
      aBetter.push(j);
      if (aBetter.length > nCap) return null;
    }
  }
  aBetter.sort((a, b) => (aSeries[a] as number) - (aSeries[b] as number) || a - b);
  const aTaken: number[] = [];
  for (const j of aBetter) {
    if (aTaken.every((p) => Math.abs(p - j) >= nSize)) {
      aTaken.push(j);
      if (aTaken.length >= N_TOP_RANK_MAX) return null;
    }
  }
  return aTaken.length + 1;
}

/** "PB n!" place (2-10) of the newest window of a rolling series (oldest first), or null. */
export function topAverageRank(aSeries: readonly (number | null)[], nSize: number): number | null {
  const nEnd = aSeries.length - 1;
  if (nSize > N_AVERAGE_RANK_MAX_SIZE || aSeries.length < averageRankMinSolves(nSize)) return null;
  const nPlace = averagePlaceAt(aSeries, nSize, nEnd);
  if (nPlace === null || nPlace < 2) return null;
  for (let j = Math.max(0, nEnd - nSize + 1); j < nEnd; j++) {
    if (j + 1 < averageRankMinSolves(nSize)) continue;
    const nEarlier = averagePlaceAt(aSeries, nSize, j);
    if (nEarlier !== null && nEarlier <= nPlace) return null;
  }
  return nPlace;
}

/** Rolling series of an AoN / MoN stat id (the shared one when the session statistics keep it), else null. */
function statSeries(sId: string, stats: SessionStats): readonly (number | null)[] | null {
  const spec = parseStat(sId);
  if (!spec || (spec.kind !== "ao" && spec.kind !== "mo")) return null;
  const shared = stats.averages[`${spec.kind}${spec.nSize}` as AverageKey] as SessionStats["averages"][AverageKey] | undefined;
  if (shared) return shared.series;
  return spec.kind === "ao" ? rollingAverage(stats.values, spec.nSize) : rollingMean(stats.values, spec.nSize);
}

/** "PB n!" place per stat id (null for non-averages, windows over 12 and everything outside places 2-10). */
export function statRanks(aIds: readonly string[], stats: SessionStats): (number | null)[] {
  return aIds.map((sId) => {
    const spec = parseStat(sId);
    if (!spec || (spec.kind !== "ao" && spec.kind !== "mo") || spec.nSize > N_AVERAGE_RANK_MAX_SIZE) return null;
    const aSeries = statSeries(sId, stats);
    return aSeries ? topAverageRank(aSeries, spec.nSize) : null;
  });
}

/** True when the timer's stats card shows a "PB n!" badge on an average (the haptic after a save). */
export function hasAverageBadge(session: Session | null, aNewestFirst: readonly Solve[]): boolean {
  if (!session || session.type === "compsim" || session.event === "333mbf") return false;
  const aIds = sessionStats(session.stats, /^\d{3}bf$/.test(session.event));
  return statRanks(aIds, sessionData(aNewestFirst).stats).some((n) => n !== null);
}
