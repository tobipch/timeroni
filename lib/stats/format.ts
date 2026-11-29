import { formatAverageMs, formatMs, type Precision } from "@/lib/timer/time";
import { DNF } from "./average";

/** Formats a statistic: averages/means are rounded, singles truncated, to the shown precision. */
export function formatStat(nMs: number | null | undefined, nDp: Precision = 3, bSingle = false): string {
  if (nMs === null || nMs === undefined) return "-";
  if (nMs === DNF) return "DNF";
  return bSingle ? formatMs(nMs, nDp) : formatAverageMs(nMs, nDp);
}
