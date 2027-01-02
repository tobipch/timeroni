/** Advance width of a Recursive MONO glyph (0.6 em) plus a little room for the bold weight. */
const N_MONO_ADVANCE_EM = 0.62;

/**
 * Font size for a mono value that must stay on one line: the given size where it fits, otherwise
 * smaller, so it just fills the nearest `@container` (CubeTime's scaling text). With a mono font the
 * width is a function of the character count, so no measuring is needed. `nSharePct`: the part of the
 * container's width the value may take (a label beside it takes the rest).
 */
export function fitFontSize(sValue: string, nMaxPx: number, nSharePct = 100): string {
  return `min(${nMaxPx}px, calc(${(nSharePct / (Math.max(1, sValue.length) * N_MONO_ADVANCE_EM)).toFixed(3)}cqi * var(--emoji-fit, 1)))`;
}
