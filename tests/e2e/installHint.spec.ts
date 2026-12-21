import { expect, test } from "@playwright/test";
import { openTimer } from "./helpers";

const IOS_SAFARI_26 = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";
const ANDROID_FIREFOX = "Mozilla/5.0 (Android 14; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0";
const IOS_INSTAGRAM = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 357.0.0.25.101";

test("install hint: per device; Android Chrome only with Chrome's own install offer", async ({ page, browserName, isMobile }) => {
  await openTimer(page);
  const hint = page.getByTestId("install-hint");
  if (!(browserName === "webkit" && isMobile)) {
    // Desktop Chrome and Pixel (Chrome) in tests: the browser sends no install offer, so no banner.
    await expect(hint).toHaveCount(0);
    return;
  }
  await expect(hint).toBeVisible();
  await page.getByRole("link", { name: "Times" }).click();
  await expect(hint).toHaveCount(0);
});

test.describe("iPhone Safari 26", () => {
  test.use({ userAgent: IOS_SAFARI_26 });

  test("steps with the ... menu; X snoozes the banner, it comes back when the snooze ends", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "user agent override is enough in one engine");
    await openTimer(page);
    const hint = page.getByTestId("install-hint");
    await expect(hint).toContainText("Add to Home Screen");
    await hint.getByRole("button", { name: "Show how" }).click();
    const guide = page.getByRole("dialog", { name: "Add to Home Screen" });
    await expect(guide.getByTestId("install-steps").locator("li")).toHaveCount(4);
    await expect(guide).toContainText("at the bottom right");
    await expect(guide).toContainText("Open as Web App");
    await guide.getByRole("button", { name: "Close" }).click();

    await hint.getByRole("button", { name: "Dismiss" }).click();
    await expect(hint).toHaveCount(0);
    await page.reload();
    await expect(page.getByTestId("session-picker")).not.toHaveText("Loading...");
    await expect(hint).toHaveCount(0);
    const snooze = await page.evaluate(() => {
      const settings = JSON.parse(localStorage.getItem("timeroni.settings.v1") ?? "{}") as { nInstallHintDismissals: number; nInstallHintHiddenUntil: number };
      return { n: settings.nInstallHintDismissals, nWait: settings.nInstallHintHiddenUntil - Date.now() };
    });
    expect(snooze.n).toBe(1);
    expect(snooze.nWait).toBeGreaterThan(4 * 60_000);
    expect(snooze.nWait).toBeLessThanOrEqual(5 * 60_000);
    // Snooze over: back again.
    await page.evaluate(() => {
      const settings = JSON.parse(localStorage.getItem("timeroni.settings.v1") ?? "{}") as Record<string, unknown>;
      localStorage.setItem("timeroni.settings.v1", JSON.stringify({ ...settings, nInstallHintHiddenUntil: Date.now() - 1 }));
    });
    await page.reload();
    await expect(hint).toBeVisible();

    // Settings keep the guide reachable.
    await page.getByRole("link", { name: "Settings" }).click();
    await page.getByTestId("install-row").click();
    await expect(page.getByRole("dialog", { name: "Add to Home Screen" })).toBeVisible();
  });
});

test.describe("Android Firefox", () => {
  test.use({ userAgent: ANDROID_FIREFOX });

  test("sends to Chrome", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "user agent override is enough in one engine");
    await openTimer(page);
    const hint = page.getByTestId("install-hint");
    await expect(hint).toContainText("Only works in Chrome");
    await expect(hint.getByRole("link", { name: "Open in Chrome" })).toHaveAttribute("href", /^intent:\/\/localhost:\d+\/#Intent;scheme=https;package=com\.android\.chrome;end$/);
    await hint.getByRole("button", { name: /Install as an app/ }).click();
    const guide = page.getByRole("dialog", { name: "Install Timeroni" });
    await expect(guide).toContainText("Firefox can't install Timeroni as an app. Chrome can.");
    await expect(guide.getByRole("link", { name: "Open in Chrome" })).toBeVisible();
  });
});

test.describe("iPhone, Instagram", () => {
  test.use({ userAgent: IOS_INSTAGRAM });

  test("asks to open Safari first", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "user agent override is enough in one engine");
    await openTimer(page);
    await page.getByTestId("install-hint").getByRole("button", { name: "Show how" }).click();
    const guide = page.getByRole("dialog", { name: "Open in Safari" });
    await expect(guide).toContainText("opened inside Instagram");
    await expect(guide.getByRole("button", { name: "Copy link" })).toBeVisible();
  });
});
