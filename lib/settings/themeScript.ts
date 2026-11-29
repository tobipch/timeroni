import { S_SETTINGS_KEY } from "./storageKey";

/*
 * Inline script for <head>: applies the "Override System Appearance" setting before the first paint, so
 * the page does not flash in the system theme. Any failure (no storage, invalid JSON) intentionally leaves
 * the system appearance in place; the settings module validates and reports storage problems later.
 */
export const S_THEME_SCRIPT = `(function(){try{var s=JSON.parse(localStorage.getItem(${JSON.stringify(
  S_SETTINGS_KEY,
)})||"{}");if(s&&s.bOverrideAppearance===true){document.documentElement.dataset.theme=s.bDarkMode===false?"light":"dark";}}catch(e){}})();`;
