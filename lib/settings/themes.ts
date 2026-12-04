/**
 * Theme presets (user request, approved prototype "Timeroni Themes"): colours for the gradient, the accent
 * (fill behind white text) and accent text, per dark and light appearance; Swisscubing also tints the
 * background and cards. "timeroni" is the original look (no overrides).
 *
 * The values reach CSS as custom properties on <html> (`--p-dark-accent`, `--p-light-bg`, `--p-g1`, ...),
 * set before the first paint by the theme script and kept in sync by useAppearance; globals.css reads
 * them with the original colours as fallbacks, so the light / dark switch stays pure CSS.
 */

export const A_THEME_IDS = ["timeroni", "swiss", "matcha", "sunset", "lavender", "ocean", "sakura", "graphite"] as const;
export type ThemeId = (typeof A_THEME_IDS)[number];

/** Colours of one appearance; only the keys a preset changes. */
export interface ThemeColours {
  accent?: string;
  "accent-text"?: string;
  bg?: string;
  surface?: string;
  "surface-2"?: string;
}

export interface ThemePreset {
  id: ThemeId;
  sName: string;
  sDescription: string;
  /** Static gradient (from, to). */
  gradient: readonly [string, string];
  dark: ThemeColours;
  light: ThemeColours;
}

/** The original look: the values globals.css falls back to. */
export const BASE_COLOURS = {
  dark: { accent: "#486ddd", "accent-text": "#5f82ec", bg: "#000000", surface: "#1e1f21", "surface-2": "#121314" },
  light: { accent: "#496ddf", "accent-text": "#405fc3", bg: "#f0f2fa", surface: "#ffffff", "surface-2": "#f8f9fd" },
} as const satisfies Record<"dark" | "light", Required<ThemeColours>>;

export const A_THEME_PRESETS: readonly ThemePreset[] = [
  { id: "timeroni", sName: "Timeroni", sDescription: "The original blue", gradient: ["#91b0ff", "#365deb"], dark: {}, light: {} },
  {
    id: "swiss",
    sName: "Swisscubing",
    sDescription: "Swiss red and white",
    gradient: ["#ff7a70", "#d52b1e"],
    dark: { accent: "#d52b1e", "accent-text": "#ff6e64", bg: "#0b0606", surface: "#221515", "surface-2": "#150c0c" },
    light: { accent: "#c8241a", "accent-text": "#b8221a", bg: "#fff5f4", surface: "#ffffff", "surface-2": "#fff9f8" },
  },
  { id: "matcha", sName: "Matcha", sDescription: "Soft green", gradient: ["#a6e3a1", "#2f9e5f"], dark: { accent: "#25804c", "accent-text": "#4cc27d" }, light: { accent: "#237a48", "accent-text": "#1d6e40" } },
  { id: "sunset", sName: "Sunset", sDescription: "Peach to coral", gradient: ["#ffc078", "#e8505b"], dark: { accent: "#c93c47", "accent-text": "#ff8a6b" }, light: { accent: "#c13742", "accent-text": "#b3303b" } },
  { id: "lavender", sName: "Lavender", sDescription: "Lilac to violet", gradient: ["#c9b2ff", "#7448d8"], dark: { accent: "#7448d8", "accent-text": "#a98bff" }, light: { accent: "#6a3fcf", "accent-text": "#6239c4" } },
  { id: "ocean", sName: "Ocean", sDescription: "Aqua to deep sea", gradient: ["#7fe0dc", "#167fae"], dark: { accent: "#13729b", "accent-text": "#4cc3e0" }, light: { accent: "#106a91", "accent-text": "#0e6286" } },
  { id: "sakura", sName: "Sakura", sDescription: "Blossom pink", gradient: ["#ffc2d6", "#d9487f"], dark: { accent: "#c2386d", "accent-text": "#ff8fb7" }, light: { accent: "#b53266", "accent-text": "#a82d5e" } },
  { id: "graphite", sName: "Graphite", sDescription: "No colour, just grey", gradient: ["#d4d6db", "#5e6472"], dark: { accent: "#4d5361", "accent-text": "#b4b8c2" }, light: { accent: "#4d5361", "accent-text": "#454b58" } },
];

export function getThemePreset(id: ThemeId): ThemePreset {
  return A_THEME_PRESETS.find((p) => p.id === id) ?? (A_THEME_PRESETS[0] as ThemePreset);
}

/** Custom properties a preset sets on <html> (empty for the original look). */
export function themeProperties(id: ThemeId): Record<string, string> {
  const preset = getThemePreset(id);
  if (preset.id === "timeroni") return {};
  const out: Record<string, string> = { "--p-g1": preset.gradient[0], "--p-g2": preset.gradient[1] };
  for (const sMode of ["dark", "light"] as const) {
    for (const [sKey, sValue] of Object.entries(preset[sMode])) out[`--p-${sMode}-${sKey}`] = sValue;
  }
  return out;
}

/** Every property name a preset can set (to clear them when the preset changes). */
export const A_THEME_PROPERTY_NAMES: readonly string[] = ["--p-g1", "--p-g2", ...(["dark", "light"] as const).flatMap((sMode) => Object.keys(BASE_COLOURS[sMode]).map((sKey) => `--p-${sMode}-${sKey}`))];

/** The background colour of a preset for the theme-color metas. */
export function themeBackground(id: ThemeId, sMode: "dark" | "light"): string {
  return getThemePreset(id)[sMode].bg ?? BASE_COLOURS[sMode].bg;
}

/** For the pre-paint inline script: preset id -> properties. */
export const S_THEME_PROPERTIES_JSON = JSON.stringify(Object.fromEntries(A_THEME_IDS.map((id) => [id, themeProperties(id)])));
