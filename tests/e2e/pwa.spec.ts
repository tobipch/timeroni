import { expect, test, type Page } from "@playwright/test";
import { consoleProblems, expectPhase, openTimer, pointer, startSolve } from "./helpers";

// Playwright supports service workers only in Chromium; iOS is covered by the device checklist.
test.skip(({ browserName }) => browserName !== "chromium", "service workers are Chromium-only in Playwright");

async function waitForServiceWorker(page: Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
}

test("installable: valid manifest, icons and no installability errors", async ({ page }) => {
  await openTimer(page);
  await waitForServiceWorker(page);
  const manifest = await (await page.request.get("/manifest.webmanifest")).json();
  expect(manifest).toMatchObject({ name: "Timeroni", display: "standalone", start_url: "/" });
  for (const icon of manifest.icons as { src: string }[]) {
    expect((await page.request.get(icon.src)).status()).toBe(200);
  }
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute("href", /apple-touch-icon\.png/);
  await expect(page.locator('meta[name="apple-mobile-web-app-capable"]')).toHaveAttribute("content", "yes");
  const cdp = await page.context().newCDPSession(page);
  const { installabilityErrors } = await cdp.send("Page.getInstallabilityErrors");
  expect(installabilityErrors).toEqual([]);
  await expect(page.getByTestId("update-banner")).toHaveCount(0);
  expect(consoleProblems(page)).toEqual([]);
});

test("starts and works completely offline", async ({ page, context }) => {
  await openTimer(page);
  await waitForServiceWorker(page);
  await context.setOffline(true);

  await page.reload();
  await expect(page.getByTestId("session-picker")).not.toHaveText("Loading...");
  // cubing.js (scramble worker and 2D image) comes from the cache.
  await expect(page.getByTestId("scramble")).not.toHaveText(/Generating/, { timeout: 20_000 });
  await expect(page.getByTestId("scramble-preview").locator("twisty-player")).toBeAttached();

  await startSolve(page);
  await pointer(page, "pointerdown");
  await pointer(page, "pointerup");
  await expectPhase(page, "result");
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 1");

  // Client-side navigation and direct loads of every page work offline.
  await page.getByRole("link", { name: "Times" }).click();
  await expect(page.getByTestId("times-count")).toHaveText("1 solve");
  for (const sPath of ["/stats", "/sessions", "/settings", "/"]) {
    await page.goto(sPath);
    await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  }
  await page.goto("/stats");
  // The graph code is a lazily loaded chunk: it must come from the cache, not fail.
  await expect(page.getByText(/Graph failed/)).toHaveCount(0);
  await expect(page.getByTestId("time-graph").locator("canvas")).toBeVisible({ timeout: 15_000 });
  await context.setOffline(false);
});
