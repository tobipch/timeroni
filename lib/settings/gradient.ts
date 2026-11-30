/**
 * CubeTime's "Gradient" setting: Static (the app's blue gradient) or Dynamic (a gradient that follows
 * the time of day, ten steps from night blue over morning yellow to evening purple). It colours the
 * stats blocks, charts and the timer tab capsule through --color-gradient-from / --color-gradient-to.
 */

export type GradientColours = readonly [string, string];

export const STATIC_GRADIENT: GradientColours = ["#91b0ff", "#365deb"];

/** Dynamic gradients, early morning to night (CubeTime's colour values). */
export const A_DYNAMIC_GRADIENTS: readonly GradientColours[] = [
  ["#05537a", "#0093c1"],
  ["#007caa", "#52c8cd"],
  ["#3ec4d0", "#e6e29a"],
  ["#94d7be", "#ffd325"],
  ["#ffd63c", "#ff9e45"],
  ["#ffc337", "#fc7018"],
  ["#ff9528", "#fb5b5c"],
  ["#f77d4f", "#d35082"],
  ["#d95378", "#8548ba"],
  ["#702f86", "#3f248f"],
];

/** First hour (local time) of each dynamic gradient; the last one also covers the hours before 2. */
const A_START_HOURS = [2, 6, 8, 9, 10, 12, 14, 16, 19, 21] as const;

export function dynamicGradientIndex(nHour: number): number {
  if (nHour < A_START_HOURS[0]) return A_START_HOURS.length - 1;
  return A_START_HOURS.reduce<number>((nIndex, nStart, i) => (nHour >= nStart ? i : nIndex), 0);
}

export function currentGradient(bStatic: boolean, date: Date): GradientColours {
  return bStatic ? STATIC_GRADIENT : (A_DYNAMIC_GRADIENTS[dynamicGradientIndex(date.getHours())] ?? STATIC_GRADIENT);
}

/**
 * The same choice as a self-contained script expression for the pre-paint inline script:
 * evaluates to [from, to] for the current hour.
 */
export const S_DYNAMIC_GRADIENT_EXPR = `(function(h){var g=${JSON.stringify(A_DYNAMIC_GRADIENTS)},s=${JSON.stringify(A_START_HOURS)},i=g.length-1;if(h>=s[0]){for(var k=0;k<s.length;k++){if(h>=s[k])i=k;}}return g[i];})(new Date().getHours())`;
