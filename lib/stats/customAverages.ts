import { averageOfValues, effectiveMs, meanOfValues, trimEachEnd, weightedOfValues, type TimedResult } from "./average";
import { bestOf, rollingAverage, rollingMean, type BestValue } from "./rolling";
import { rollingWeighted, sessionMean } from "./summary";

/**
 * Custom stats of a session (user request, approved mock-up): up to 5 entries for the Stats tab, the first
 * three or four also on the timer card. Ids: "ao<N>" (trimmed average), "mo<N>" (mean of N), "wo<N>" (BLD weighted
 * average), "mean" (session mean), "best" (best single), "success" (BLD success rate).
 */
export const N_MAX_CUSTOM_STATS = 5;
/**
 * The timer card shows this many, the first of the list, in large digits (user request 2026-12-23): three
 * beside or below the scramble image, four without it (user request 2026-12-24).
 */
export const timerStatCount = (bScrambleImage: boolean) => (bScrambleImage ? 3 : 4);
const RE_STAT_ID = /^(?:(ao|mo|wo)(\d{1,4})|mean|best|success)$/;

const A_DEFAULT_STATS = ["ao5", "ao12", "ao100", "mean"] as const;
const A_DEFAULT_BLD_STATS = ["ao5", "success", "wo50", "mean"] as const;

export type StatSpec =
  | { kind: "ao" | "mo" | "wo"; nSize: number }
  | { kind: "mean" | "best" | "success" };

/** Window sizes: Ao 3-1000, Mo 2-1000, Wo 2-1000 (fewer makes no sense). */
const M_MIN_SIZE = { ao: 3, mo: 2, wo: 2 } as const;
export const N_MAX_STAT_SIZE = 1000;

export function parseStat(sId: string): StatSpec | null {
  const match = RE_STAT_ID.exec(sId);
  if (!match) return null;
  if (!match[1]) return { kind: sId as "mean" | "best" | "success" };
  const kind = match[1] as "ao" | "mo" | "wo";
  const nSize = Number(match[2]);
  return nSize >= M_MIN_SIZE[kind] && nSize <= N_MAX_STAT_SIZE ? { kind, nSize } : null;
}

export function statLabel(sId: string): string {
  return sId.toUpperCase();
}

/** Short explanation for the customise sheet ("trims 3": 3 per end). */
export function statNote(spec: StatSpec): string {
  switch (spec.kind) {
    case "ao": {
      // Fits beside the up / down / remove buttons on a phone ("trims 3" = 3 per end).
      return `trims ${trimEachEnd(spec.nSize)}`;
    }
    case "mo":
      return "plain mean";
    case "wo":
      return `fastest ${Math.floor(spec.nSize / 2)}`;
    case "mean":
      return "whole session";
    case "best":
      return "best single";
    case "success":
      return "non-DNF share";
  }
}

/** The list a session shows: its own valid entries, else the default for its event. */
export function sessionStats(aIds: readonly string[] | undefined, bBld: boolean): string[] {
  const aValid = (aIds ?? []).filter((s) => parseStat(s) !== null).slice(0, N_MAX_CUSTOM_STATS);
  if (aValid.length > 0) return aValid;
  return [...(bBld ? A_DEFAULT_BLD_STATS : A_DEFAULT_STATS)];
}

export type StatValue = { kind: "time"; nMs: number | null } | { kind: "rate"; nRate: number | null };

/** Current value from solves newest first (cheap: only the last window). */
export function currentStat(spec: StatSpec, aNewestFirst: readonly TimedResult[]): StatValue {
  const window = (n: number) => (aNewestFirst.length < n ? null : aNewestFirst.slice(0, n).map(effectiveMs));
  switch (spec.kind) {
    case "ao": {
      const a = window(spec.nSize);
      return { kind: "time", nMs: a ? averageOfValues(a) : null };
    }
    case "mo": {
      const a = window(spec.nSize);
      return { kind: "time", nMs: a ? meanOfValues(a) : null };
    }
    case "wo": {
      const a = window(spec.nSize);
      return { kind: "time", nMs: a ? weightedOfValues(a) : null };
    }
    case "mean":
      return { kind: "time", nMs: sessionMean(aNewestFirst.map(effectiveMs)) };
    case "best":
      return { kind: "time", nMs: bestOf(aNewestFirst.map(effectiveMs))?.nValue ?? null };
    case "success":
      return { kind: "rate", nRate: aNewestFirst.length === 0 ? null : aNewestFirst.filter((s) => s.penalty !== "dnf").length / aNewestFirst.length };
  }
}

/** "88 to go": how many solves an ao / mo / wo still needs before it has a value; null when it has enough. */
export function toGoText(spec: StatSpec, nSolves: number): string | null {
  return "nSize" in spec && nSolves < spec.nSize ? `${spec.nSize - nSolves} to go` : null;
}

/**
 * Value of a window stat (ao / mo / wo) for the window ending at `nEnd` (index in the oldest-first
 * solves), as it was right after that solve; null for other kinds or when fewer solves came before.
 */
export function windowStatAt(spec: StatSpec, aOldestFirst: readonly TimedResult[], nEnd: number): number | null {
  if (spec.kind !== "ao" && spec.kind !== "mo" && spec.kind !== "wo") return null;
  if (nEnd < 0 || nEnd >= aOldestFirst.length || nEnd + 1 < spec.nSize) return null;
  const aValues = aOldestFirst.slice(nEnd + 1 - spec.nSize, nEnd + 1).map(effectiveMs);
  if (spec.kind === "ao") return averageOfValues(aValues);
  return spec.kind === "mo" ? meanOfValues(aValues) : weightedOfValues(aValues);
}

/** Best window over the session (values oldest first); null for entries without a "best" (mean, rate). */
export function bestStat(spec: StatSpec, aValuesOldestFirst: readonly number[]): BestValue | null {
  switch (spec.kind) {
    case "ao":
      return bestOf(rollingAverage(aValuesOldestFirst, spec.nSize));
    case "mo":
      return bestOf(rollingMean(aValuesOldestFirst, spec.nSize));
    case "wo":
      return bestOf(rollingWeighted(aValuesOldestFirst, spec.nSize));
    default:
      return null;
  }
}
