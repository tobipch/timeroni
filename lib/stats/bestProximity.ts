import { DNF } from "@/lib/stats/average";

/**
 * How close a current AoN / MoN / WoN is to the session's best window (timer stats card, user request,
 * approved prototype "Best-Stat-Prototyp"). The distance is relative (current / best - 1) and scaled with
 * the window size (x sqrt(N / 5)): large windows vary less, so 2.2 % at AO100 counts like 10 % at AO5.
 */
export interface BestProximity {
  /** Current value equals the best (ties count, the later window wins as in CubeTime). */
  bBest: boolean;
  /** Scaled relative distance (0 at the best). */
  nDistance: number;
  /** Filled part of the proximity line, 0..1 (at least a sliver so the line never looks broken). */
  nFill: number;
  /** Opacity of the line: 1 up to 10 % distance, then down to 0.25 at 35 %. */
  nOpacity: number;
}

const N_FULL_OPACITY_DISTANCE = 0.1;
const N_EMPTY_DISTANCE = 0.35;
const N_MIN_OPACITY = 0.25;
const N_MIN_FILL = 0.03;

export function bestProximity(nCurrentMs: number | null, nBestMs: number | null, nSize: number): BestProximity | null {
  if (nCurrentMs === null || nBestMs === null || nCurrentMs === DNF || nBestMs === DNF || nBestMs <= 0) return null;
  if (nCurrentMs <= nBestMs) return { bBest: true, nDistance: 0, nFill: 1, nOpacity: 1 };
  const nDistance = (nCurrentMs / nBestMs - 1) * Math.sqrt(nSize / 5);
  const nFill = Math.max(N_MIN_FILL, 1 - nDistance / N_EMPTY_DISTANCE);
  const nFade = (nDistance - N_FULL_OPACITY_DISTANCE) / (N_EMPTY_DISTANCE - N_FULL_OPACITY_DISTANCE);
  const nOpacity = nDistance <= N_FULL_OPACITY_DISTANCE ? 1 : Math.max(N_MIN_OPACITY, 1 - nFade * (1 - N_MIN_OPACITY));
  return { bBest: false, nDistance, nFill, nOpacity };
}
