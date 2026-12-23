import type { AverageKey, SessionStats } from "./summary";

/** A best the newest solve just set: the single, or an average with its value. */
export interface NewBest {
  key: "single" | AverageKey;
  nValue: number;
}

/**
 * The PB line above the time ("New PB: ao5 9.017", user request 2026-12-23): which of single, ao5 and ao12
 * (`aAverages`) the newest solve improved. Only real improvements: strictly better than every earlier value,
 * and there must be an earlier one (the first ao5 of a session is no news). Larger averages are left out: an
 * ao100 of an improving session would be a PB after almost every solve.
 */
export function newBests(stats: SessionStats, aAverages: readonly AverageKey[]): NewBest[] {
  const aSeries: { key: NewBest["key"]; series: readonly (number | null)[] }[] = [
    { key: "single", series: stats.values },
    ...aAverages.map((key) => ({ key, series: stats.averages[key].series })),
  ];
  return aSeries.flatMap(({ key, series }) => {
    const nValue = series.at(-1);
    if (nValue === null || nValue === undefined || !Number.isFinite(nValue)) return [];
    let bEarlier = false;
    for (let i = 0; i < series.length - 1; i++) {
      const nOther = series[i];
      if (nOther === null || nOther === undefined) continue;
      if (nOther <= nValue) return [];
      bEarlier = true;
    }
    return bEarlier ? [{ key, nValue }] : [];
  });
}
