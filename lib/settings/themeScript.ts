import { S_SETTINGS_KEY } from "./storageKey";

/*
 * Inline script for <head>: applies the "Override System Appearance" and "Font Weight" settings before
 * the first paint, so the page does not flash in the system theme or the default weight. Any failure (no storage, invalid JSON) intentionally leaves
 * the system appearance in place; the settings module validates and reports storage problems later.
 */
export const S_THEME_SCRIPT = `(function(){try{var s=JSON.parse(localStorage.getItem(${JSON.stringify(
  S_SETTINGS_KEY,
)})||"{}");var r=document.documentElement;if(s&&s.bOverrideAppearance===true){r.dataset.theme=s.bDarkMode===false?"light":"dark";}if(s&&typeof s.nFontWeight==="number"&&s.nFontWeight>=300&&s.nFontWeight<=800){r.style.setProperty("--font-weight-recursive",String(s.nFontWeight));}}catch(e){}})();`;
