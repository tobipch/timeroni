import { describe, expect, it } from "vitest";
import { A_SNOOZE_MS, chromeIntentUrl, detectInstallTarget, isHintDue, snoozeHint } from "@/lib/platform/installTarget";

const phone = (sUa: string, sPlatform = "iPhone", nMaxTouchPoints = 5) => detectInstallTarget({ sUa, sPlatform, nMaxTouchPoints, bStandalone: false });

const IOS_SAFARI_18 = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const IOS_SAFARI_26 = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";
const IPAD_DESKTOP_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15";
const IOS_CHROME = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1";
const IOS_FIREFOX = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/133.0 Mobile/15E148 Safari/605.1.15";
const IOS_INSTAGRAM = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 357.0.0.25.101 (iPhone15,2; iOS 18_0; de_CH)";
const IOS_WEBVIEW = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";
const ANDROID_CHROME = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const ANDROID_FIREFOX = "Mozilla/5.0 (Android 14; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0";
const ANDROID_SAMSUNG = "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36";
const ANDROID_WEBVIEW = "Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36";
const ANDROID_INSTAGRAM = `${ANDROID_WEBVIEW} Instagram 357.0.0.25.101 Android`;
const ANDROID_UNKNOWN = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) SomeBrowser/1.0 Mobile";
const DESKTOP_CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const DESKTOP_FIREFOX = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0";

describe("detectInstallTarget", () => {
  it("installed: nothing to do, whatever the browser", () => {
    expect(detectInstallTarget({ sUa: ANDROID_FIREFOX, sPlatform: "Linux", nMaxTouchPoints: 5, bStandalone: true })).toEqual({ kind: "installed" });
  });

  it("iPhone Safari: Share in the bar before 26, in the ... menu from 26", () => {
    expect(phone(IOS_SAFARI_18)).toEqual({ kind: "ios-safari", bIpad: false, bMenuShare: false });
    expect(phone(IOS_SAFARI_26)).toEqual({ kind: "ios-safari", bIpad: false, bMenuShare: true });
  });

  it("iPad: found by its touch points although it reports a Mac", () => {
    expect(phone(IPAD_DESKTOP_UA, "MacIntel", 5)).toEqual({ kind: "ios-safari", bIpad: true, bMenuShare: false });
    expect(phone(IOS_SAFARI_18.replace("iPhone;", "iPad;"), "iPad")).toEqual({ kind: "ios-safari", bIpad: true, bMenuShare: false });
  });

  it("other iOS browsers and apps", () => {
    expect(phone(IOS_CHROME)).toEqual({ kind: "ios-browser", sBrowser: "Chrome" });
    expect(phone(IOS_FIREFOX)).toEqual({ kind: "ios-browser", sBrowser: "Firefox" });
    expect(phone(IOS_INSTAGRAM)).toEqual({ kind: "ios-inapp", sApp: "Instagram" });
    expect(phone(IOS_WEBVIEW)).toEqual({ kind: "ios-inapp", sApp: "this app" });
  });

  it("Android: Chrome installs, everything else goes to Chrome", () => {
    expect(phone(ANDROID_CHROME, "Linux armv8l")).toEqual({ kind: "android-chrome" });
    expect(phone(ANDROID_FIREFOX, "Linux armv8l")).toEqual({ kind: "android-other", sBrowser: "Firefox" });
    expect(phone(ANDROID_SAMSUNG, "Linux armv8l")).toEqual({ kind: "android-other", sBrowser: "Samsung Internet" });
    expect(phone(ANDROID_WEBVIEW, "Linux armv8l")).toEqual({ kind: "android-other", sBrowser: "this app" });
    expect(phone(ANDROID_INSTAGRAM, "Linux armv8l")).toEqual({ kind: "android-other", sBrowser: "Instagram" });
    expect(phone(ANDROID_UNKNOWN, "Linux armv8l")).toEqual({ kind: "android-other", sBrowser: "this browser" });
  });

  it("computers", () => {
    expect(phone(DESKTOP_CHROME, "Win32", 0)).toEqual({ kind: "desktop-chromium" });
    expect(phone(IPAD_DESKTOP_UA, "MacIntel", 0)).toEqual({ kind: "mac-safari" });
    expect(phone(IPAD_DESKTOP_UA.replace("Version/26.0", "Version/16.6"), "MacIntel", 0)).toEqual({ kind: "none" });
    expect(phone(DESKTOP_FIREFOX, "Win32", 0)).toEqual({ kind: "none" });
  });
});

describe("install banner snooze", () => {
  it("comes back after 5 min, 1 h, 1 d, 3 d, 7 d, 30 d, then never", () => {
    let snooze = { nDismissals: 0, nHiddenUntil: 0 };
    expect(isHintDue(snooze, 1000)).toBe(true);
    const aWaits: number[] = [];
    for (let i = 0; i < 6; i++) {
      snooze = snoozeHint(snooze, 1000);
      aWaits.push(snooze.nHiddenUntil - 1000);
      expect(isHintDue(snooze, snooze.nHiddenUntil - 1)).toBe(false);
      expect(isHintDue(snooze, snooze.nHiddenUntil)).toBe(true);
    }
    expect(aWaits).toEqual(A_SNOOZE_MS);
    expect(aWaits).toEqual([300_000, 3_600_000, 86_400_000, 259_200_000, 604_800_000, 2_592_000_000]);
    snooze = snoozeHint(snooze, 1000);
    expect(snooze.nDismissals).toBe(7);
    expect(isHintDue(snooze, Date.now() + 100 * 365 * 86_400_000)).toBe(false);
  });
});

it("Chrome intent link keeps the host", () => {
  expect(chromeIntentUrl("timeroni.vercel.app")).toBe("intent://timeroni.vercel.app/#Intent;scheme=https;package=com.android.chrome;end");
});
