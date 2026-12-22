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
  expect((manifest.shortcuts as { url: string }[]).map((s) => s.url)).toContain("/tools?tool=battle");
  expect(manifest.share_target).toMatchObject({ action: "/import/share", method: "POST", enctype: "multipart/form-data" });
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
  await expect(page.getByTestId("best-single")).not.toHaveText("-");
  await expect(page.getByText(/failed/)).toHaveCount(0);
  await context.setOffline(false);
});

test("tab switches do not hang on a connection that hangs (weak signal, captive wifi)", async ({ page, context }) => {
  await openTimer(page);
  await waitForServiceWorker(page);
  // Every Next.js page request (prefetch and tab switch) hangs, as on a half-dead connection.
  await context.route((url) => url.searchParams.has("_rsc"), () => undefined);
  await page.reload();
  await expect(page.getByTestId("session-picker")).not.toHaveText("Loading...");
  // The tabs come from the service worker's cache, also after Next.js forgot its prefetched pages (5 minutes),
  // and the app is not loaded again.
  await page.evaluate(() => {
    const now = Date.now.bind(Date);
    Date.now = () => now() + 6 * 60_000;
    (window as { bSameLoad?: boolean }).bSameLoad = true;
  });
  for (const [sName, re] of [["Times", /\/times$/], ["Stats", /\/stats$/], ["Sessions", /\/sessions$/]] as const) {
    const nStart = Date.now();
    await page.getByRole("link", { name: sName }).click();
    await expect(page).toHaveURL(re);
    expect(Date.now() - nStart).toBeLessThan(2500);
  }
  expect(await page.evaluate(() => (window as { bSameLoad?: boolean }).bSameLoad)).toBe(true);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
});

test("share target: a file shared to the app opens the import preview", async ({ page }) => {
  await openTimer(page);
  await waitForServiceWorker(page);
  const sBackup = JSON.stringify({ session1: [[[0, 12345], "R U", "", 1714564800]], properties: {} });
  // What Android does for "Share to Timeroni": a multipart POST to the share action, answered by the worker.
  const sLocation = await page.evaluate(async (sText) => {
    const form = new FormData();
    form.append("file", new File([sText], "cstimer.txt", { type: "text/plain" }));
    const response = await fetch("/import/share", { method: "POST", body: form, redirect: "manual" });
    return response.type;
  }, sBackup);
  expect(sLocation).toBe("opaqueredirect");
  await page.goto("/import?shared=1");
  await expect(page.getByTestId("import-session")).toHaveCount(1);
  await expect(page.getByText("cstimer.txt")).toBeVisible();
  expect(new URL(page.url()).search).toBe("");
  // The inbox is emptied: opening the link again finds nothing.
  await page.goto("/import?shared=1");
  await expect(page.getByText(/The shared file did not arrive/)).toBeVisible();
  expect(consoleProblems(page)).toEqual([]);
});
