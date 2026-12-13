/** Scramble history on the timer (user request): swipe the scramble to see the scrambles of the last solves. */

/** How far back the history goes (as many as the recent-attempts strip shows). */
export const N_SCRAMBLE_HISTORY = 12;

/** The newest solves that have a scramble (newest first), at most N_SCRAMBLE_HISTORY. */
export function scrambleHistory<T extends { scramble: string }>(aSolvesNewestFirst: readonly T[]): T[] {
  const aResult: T[] = [];
  for (const solve of aSolvesNewestFirst) {
    if (aResult.length === N_SCRAMBLE_HISTORY) break;
    if (solve.scramble.trim() !== "") aResult.push(solve);
  }
  return aResult;
}

/** Label of a history step: 1 = "Last", n = "n ago". */
export function historyLabel(nBack: number): string {
  return nBack === 1 ? "Last" : `${nBack} ago`;
}
