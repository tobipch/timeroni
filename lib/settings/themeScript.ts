import { S_DYNAMIC_GRADIENT_EXPR } from "./gradient";
import { S_THEME_PROPERTIES_JSON } from "./themes";
import { S_SETTINGS_KEY } from "./storageKey";

/*
 * Inline script for <head>: applies the "Override System Appearance", theme preset, font ("Font Weight", "Font Casualness", "Cursive Font") and "Gradient" settings before
 * the first paint, so the page does not flash in the system theme or the default weight. Any failure (no storage, invalid JSON) intentionally leaves
 * the system appearance in place; the settings module validates and reports storage problems later.
 */
export const S_THEME_SCRIPT = `(function(){try{var s=JSON.parse(localStorage.getItem(${JSON.stringify(
  S_SETTINGS_KEY,
)})||"{}");var r=document.documentElement;if(s&&s.bOverrideAppearance===true){r.dataset.theme=s.bDarkMode===false?"light":"dark";}if(s&&typeof s.nFontWeight==="number"&&s.nFontWeight>=300&&s.nFontWeight<=800){r.style.setProperty("--font-weight-recursive",String(s.nFontWeight));}if(s&&typeof s.nFontCasual==="number"&&s.nFontCasual>0&&s.nFontCasual<=1){r.style.setProperty("--font-casual",String(s.nFontCasual));r.dataset.fontFull="";}if(s&&s.bFontCursive===true){r.style.setProperty("--font-cursive","1");r.dataset.fontFull="";}var P=${S_THEME_PROPERTIES_JSON};if(s&&typeof s.themePreset==="string"&&Object.prototype.hasOwnProperty.call(P,s.themePreset)){var t=P[s.themePreset];for(var k in t){r.style.setProperty(k,t[k]);}}if(s&&s.bStaticGradient===false){var g=${S_DYNAMIC_GRADIENT_EXPR};r.style.setProperty("--color-gradient-from",g[0]);r.style.setProperty("--color-gradient-to",g[1]);}}catch(e){}})();`;
