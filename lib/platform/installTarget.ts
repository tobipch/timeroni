/**
 * Which install guidance fits this device (pure, so every user agent can be unit tested).
 * Android installs only through Chrome; iPhone and iPad through "Add to Home Screen" (Safari, and since
 * iOS 16.4 also Chrome / Edge / Firefox), never from the browser built into another app.
 */
export type InstallTarget =
  | { kind: "installed" }
  | { kind: "android-chrome" }
  | { kind: "android-other"; sBrowser: string }
  /** bMenuShare: iPhone Safari 26+, where Share sits in the "..." menu instead of the bar. */
  | { kind: "ios-safari"; bIpad: boolean; bMenuShare: boolean }
  | { kind: "ios-browser"; sBrowser: string }
  | { kind: "ios-inapp"; sApp: string }
  /** Chrome / Edge on a computer: only offered when the browser itself says it can install. */
  | { kind: "desktop-chromium" }
  | { kind: "mac-safari" }
  | { kind: "none" };

export interface DeviceInfo {
  sUa: string;
  sPlatform: string;
  nMaxTouchPoints: number;
  bStandalone: boolean;
}

const S_THIS_APP = "this app";
const S_THIS_BROWSER = "this browser";

const A_INAPP: [RegExp, string][] = [
  [/Instagram/, "Instagram"],
  [/FBAN|FBAV|FB_IAB/, "Facebook"],
  [/musical_ly|BytedanceWebview|TikTok/i, "TikTok"],
  [/Snapchat/, "Snapchat"],
  [/LinkedInApp/, "LinkedIn"],
  [/\bLine\//, "LINE"],
];

const A_ANDROID_BROWSERS: [RegExp, string][] = [
  [/SamsungBrowser/, "Samsung Internet"],
  [/Firefox\//, "Firefox"],
  [/EdgA\//, "Edge"],
  [/OPR\/|Opera/, "Opera"],
  [/MiuiBrowser/, "Mi Browser"],
  [/HuaweiBrowser/, "Huawei Browser"],
  [/YaBrowser/, "Yandex Browser"],
  [/UCBrowser/, "UC Browser"],
  [/DuckDuckGo/, "DuckDuckGo"],
  [/Vivaldi/, "Vivaldi"],
];

const A_IOS_BROWSERS: [RegExp, string][] = [
  [/CriOS\//, "Chrome"],
  [/FxiOS\//, "Firefox"],
  [/EdgiOS\//, "Edge"],
  [/OPiOS\/|OPT\//, "Opera"],
  [/DuckDuckGo/, "DuckDuckGo"],
];

function match(sUa: string, aRules: [RegExp, string][]): string | null {
  return aRules.find(([re]) => re.test(sUa))?.[1] ?? null;
}

function safariMajor(sUa: string): number {
  const m = /Version\/(\d+)/.exec(sUa);
  return m ? Number(m[1]) : 0;
}

export function detectInstallTarget({ sUa, sPlatform, nMaxTouchPoints, bStandalone }: DeviceInfo): InstallTarget {
  if (bStandalone) return { kind: "installed" };
  // iPadOS reports itself as a Mac; only the touch points give it away.
  const bTouchMac = sPlatform === "MacIntel" && nMaxTouchPoints > 1;
  if (/iPhone|iPad|iPod/.test(sUa) || bTouchMac) {
    const sApp = match(sUa, A_INAPP);
    if (sApp) return { kind: "ios-inapp", sApp };
    const sBrowser = match(sUa, A_IOS_BROWSERS);
    if (sBrowser) return { kind: "ios-browser", sBrowser };
    // Web views of other apps have no "Safari/" token.
    if (!/Safari\//.test(sUa) || !/Version\//.test(sUa)) return { kind: "ios-inapp", sApp: S_THIS_APP };
    const bIpad = /iPad/.test(sUa) || bTouchMac;
    return { kind: "ios-safari", bIpad, bMenuShare: !bIpad && safariMajor(sUa) >= 26 };
  }
  if (/Android/.test(sUa)) {
    const sApp = match(sUa, A_INAPP);
    if (sApp) return { kind: "android-other", sBrowser: sApp };
    if (/; wv\)/.test(sUa)) return { kind: "android-other", sBrowser: S_THIS_APP };
    const sBrowser = match(sUa, A_ANDROID_BROWSERS);
    if (sBrowser) return { kind: "android-other", sBrowser };
    return /Chrome\//.test(sUa) ? { kind: "android-chrome" } : { kind: "android-other", sBrowser: S_THIS_BROWSER };
  }
  if (/Chrome\/|Edg\//.test(sUa)) return { kind: "desktop-chromium" };
  if (/Macintosh/.test(sUa) && /Safari\//.test(sUa) && safariMajor(sUa) >= 17) return { kind: "mac-safari" };
  return { kind: "none" };
}

/** After the 1st, 2nd, ... X the banner comes back after these times; after the last one never again. */
export const A_SNOOZE_MS = [5 * 60_000, 3_600_000, 86_400_000, 3 * 86_400_000, 7 * 86_400_000, 30 * 86_400_000];

export interface HintSnooze {
  nDismissals: number;
  nHiddenUntil: number;
}

export function snoozeHint({ nDismissals }: HintSnooze, nNow: number): HintSnooze {
  const nWait = A_SNOOZE_MS[nDismissals];
  return { nDismissals: nDismissals + 1, nHiddenUntil: nWait === undefined ? Number.MAX_SAFE_INTEGER : nNow + nWait };
}

export function isHintDue({ nHiddenUntil }: HintSnooze, nNow: number): boolean {
  return nNow >= nHiddenUntil;
}

/** Android: opens the same page in Chrome (or Chrome's Play Store page when it is missing). */
export function chromeIntentUrl(sHost: string): string {
  return `intent://${sHost}/#Intent;scheme=https;package=com.android.chrome;end`;
}
