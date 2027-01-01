import type { Session, Solve } from "@/lib/db/schema";
import { DNF } from "@/lib/stats/average";
import { currentStat, parseStat, sessionStats } from "@/lib/stats/customAverages";
import { N_STATS_MAX, type Doing } from "./protocol";

/* What friends see beside each time: the averages this person chose for the session. Pure. */

/** The first averages of the session's list; its mean, best single and success rate do not go solve by solve. */
export function chosenAverages(session: Pick<Session, "stats" | "event"> | null): string[] {
  const aIds = sessionStats(session?.stats, /^\d{3}bf$/.test(session?.event ?? ""));
  return aIds.filter((sId) => "nSize" in (parseStat(sId) ?? {})).slice(0, N_STATS_MAX);
}

/** These averages as they were right after the solve at `nIndex`. */
export function averagesAt(aStats: readonly string[], aNewestFirst: readonly Solve[], nIndex: number): Doing["log"][number]["aAvg"] {
  return aStats.map((sId) => {
    const spec = parseStat(sId);
    if (!spec || !("nSize" in spec)) return null;
    const value = currentStat(spec, aNewestFirst.slice(nIndex, nIndex + spec.nSize));
    if (value.kind !== "time") return null;
    return value.nMs === DNF ? "dnf" : value.nMs;
  });
}
