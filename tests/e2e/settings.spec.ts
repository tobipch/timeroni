import { expect, test } from "@playwright/test";
import { consoleProblems, expectPhase, openSettings, openTimer, pointer, setSetting, startSolve } from "./helpers";

test.beforeEach(async ({ page }) => {
  await openTimer(page);
});

test.afterEach(async ({ page }) => {
  expect(consoleProblems(page)).toEqual([]);
});

test("Settings: the list opens the groups WCA Sync, General, Appearance, Bluetooth, Updates, Tutorials, Send Feedback and About", async ({ page, browserName, isMobile }) => {
  await page.getByRole("link", { name: "Settings" }).click();
  const cards = page.getByTestId("settings-groups");
  // iPhone Safari (not installed) gets "Install App" on top; the browsers in the other projects send no install offer.
  const aInstall = browserName === "webkit" && isMobile ? ["Install AppWorks offline, keeps your solves safe"] : [];
  await expect(cards.getByRole("button")).toHaveText([...aInstall, "WCA SyncBack up your solves", "General", "Appearance", "Bluetooth", "Stackmat", "Updates", "Tutorials", "Send Feedback", "About"]);
  await expect(page.getByTestId("account-card")).toHaveCount(0);

  await cards.getByRole("button", { name: "Appearance" }).click();
  await expect(page).toHaveURL(/\/settings#appearance$/);
  for (const sTitle of ["Appearance", "Background Image"]) await expect(page.getByRole("heading", { level: 2, name: sTitle, exact: true })).toBeVisible();
  // Back (button or browser) returns to the cards; the Settings tab does too.
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(cards).toBeVisible();
  await cards.getByRole("button", { name: "About" }).click();
  for (const sTitle of ["Help & About Us", "Storage", "Error log"]) await expect(page.getByRole("heading", { level: 2, name: sTitle, exact: true })).toBeVisible();
  await page.goBack();
  await expect(cards).toBeVisible();
  await cards.getByRole("button", { name: "About" }).click();
  await page.getByRole("link", { name: "Settings" }).click();
  await expect(cards).toBeVisible();
  await expect(page).toHaveURL(/\/settings$/);

  await cards.getByRole("button", { name: "About" }).click();
  await expect(page.getByTestId("licenses")).toContainText("Recursive font: SIL OFL 1.1");
  await expect(page.getByTestId("licenses")).toContainText("Puzzle icons (cubing/icons): MIT");
  await expect(page.getByTestId("licenses")).toContainText("FTO solver (Chen Shuang, cs0x7f): MIT");
  await expect(page.getByTestId("privacy")).toContainText("Without sign-in, your sessions, times and settings stay on this device.");
  // Device values for diagnosing layout gaps (browser tab here, no safe areas).
  await expect(page.getByTestId("display-info")).toContainText(/browser · \d+x\d+ of \d+ · safe 0\/0/);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await cards.getByTestId("account-row").click();
  await expect(page.getByRole("heading", { level: 1, name: "Account", exact: true })).toBeVisible();
  await expect(page.getByTestId("account-card")).toBeVisible();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await cards.getByRole("button", { name: "General" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "General", exact: true })).toBeVisible();
  // Inspection options only appear with inspection on.
  await expect(page.getByLabel("Inspection Counts Down")).toHaveCount(0);
  await page.getByLabel("Use Inspection", { exact: true }).check();
  await expect(page.getByLabel("Inspection Counts Down")).toBeVisible();
});

test("Timer Update: None shows ... while running", async ({ page }) => {
  await setSetting(page, "Timer Update", "None");
  await startSolve(page);
  await expect(page.getByTestId("time")).toHaveText("...");
  await pointer(page, "pointerdown");
  await pointer(page, "pointerup");
  await expectPhase(page, "result");
  await expect(page.getByTestId("time")).toHaveText(/^\d+\.\d{3}$/);
});

test("Scramble Image Size: medium by default, small and large change the timer's bottom cards", async ({ page }) => {
  const image = page.getByTestId("timer-scramble-image");
  const stats = page.getByTestId("timer-stats");
  const box = async () => {
    await expect(stats).toBeVisible();
    const [i, st] = [await image.boundingBox(), await stats.boundingBox()];
    if (!i || !st) throw new Error("bottom cards missing");
    return { i, st };
  };
  // Medium: 150 px high and wider than the stats card.
  let { i, st } = await box();
  expect(i.height).toBe(150);
  expect(i.width).toBeGreaterThan(st.width);
  await setSetting(page, "Scramble Image Size", "Large", "Appearance");
  ({ i, st } = await box());
  // Large: the whole width, the stats in one row below.
  expect(i.height).toBe(210);
  expect(Math.abs(i.width - st.width)).toBeLessThan(2);
  expect(st.y).toBeGreaterThan(i.y + i.height);
  await setSetting(page, "Scramble Image Size", "Small", "Appearance");
  ({ i, st } = await box());
  expect(i.height).toBe(120);
  expect(Math.abs(i.y - st.y)).toBeLessThan(2);
});

test("without the deletion prompt a swipe left deletes at once (also right after the stop)", async ({ page }) => {
  await setSetting(page, "Show Solve Deletion Prompt", false);
  await startSolve(page);
  // Stop and swipe left in the same task, so the swipe always happens while the save is in flight.
  await page.evaluate(() => {
    const el = document.querySelector("[data-testid=timer-surface]");
    if (!el) throw new Error("timer surface missing");
    const fire = (sType: string, nId: number, nX = 200) =>
      el.dispatchEvent(new PointerEvent(sType, { pointerId: nId, pointerType: "touch", isPrimary: true, bubbles: true, cancelable: true, clientX: nX, clientY: 400 }));
    fire("pointerdown", 1);
    fire("pointerup", 1);
    fire("pointerdown", 9);
    for (const nX of [185, 165, 140, 110]) fire("pointermove", 9, nX);
    fire("pointerup", 9, 110);
  });
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 0");
  await expect(page.getByRole("dialog", { name: "Delete solve?" })).toHaveCount(0);
});

test("Font Weight changes the Recursive weight; Reset Appearance Settings restores it", async ({ page }) => {
  const time = page.getByTestId("time");
  await expect(time).toHaveCSS("font-weight", "716");
  await openSettings(page, "Appearance");
  await page.getByLabel(/^Font Weight/).fill("600");
  await expect(page.getByText("Font Weight: 600")).toBeVisible();
  await page.getByRole("link", { name: "Timer" }).click();
  await expect(time).toHaveCSS("font-weight", "800");
  await page.reload();
  await expect(time).toHaveCSS("font-weight", "800");
  await openSettings(page, "Appearance");
  await page.getByRole("button", { name: "Reset Appearance Settings" }).click();
  await expect(page.getByText("Font Weight: 516")).toBeVisible();
});

test("without a sync server the account card says sign-in is not available", async ({ page }) => {
  test.skip(!!process.env.E2E_DATABASE_URL, "this server has sync configured");
  await openSettings(page, "WCA Sync");
  await expect(page.getByTestId("account-card")).toContainText("Sign-in is not available yet.");
  expect((await page.request.post("/api/sync", { data: { lastRev: 0, records: [] } })).status()).toBe(503);
  expect((await page.request.get("/api/account")).status()).toBe(200);
});

test("Font Casualness and Cursive Font use the full Recursive file, loaded only when needed", async ({ page }) => {
  const aFonts: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes(".woff2")) aFonts.push(request.url());
  });
  const fullFont = () => page.evaluate(async () => (await document.fonts.ready, [...document.fonts].some((f) => f.family.includes("Recursive Full") && f.status === "loaded")));
  await openSettings(page, "Appearance");
  expect(await fullFont()).toBe(false);

  await page.getByLabel(/^Font Casualness/).fill("0.6");
  await expect(page.getByText("Font Casualness: 0.60")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-font-full", "");
  await expect.poll(fullFont).toBe(true);
  await page.getByLabel("Cursive Font").check();
  await expect(page.getByTestId("font-preview").locator(".font-mono")).toHaveCSS("font-variation-settings", /"CASL" 0.6.*"CRSV" 1/);

  // Fullscreen preview: the timer at its real size, scramble size -/+.
  await page.getByTestId("font-preview").click();
  const preview = page.getByRole("dialog", { name: "Fullscreen Preview" });
  await expect(preview.getByText("0.000")).toBeVisible();
  await preview.getByRole("button", { name: "Larger scramble" }).click();
  await preview.getByRole("button", { name: "Close" }).click();
  await expect(page.getByText("Scramble Size: 19")).toBeVisible();

  // Applied before the first paint after a reload.
  await page.waitForLoadState("networkidle");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-font-full", "");
  await page.getByRole("button", { name: "Reset Appearance Settings" }).click();
  await expect(page.locator("html")).not.toHaveAttribute("data-font-full", /.*/);
  expect(aFonts.some((s) => s.includes("full"))).toBe(true);
});

/** A small PNG made in the page (no fixture file): a red / blue split. */
async function pngBuffer(page: import("@playwright/test").Page): Promise<Buffer> {
  const sBase64 = await page.evaluate(() => {
    const el = document.createElement("canvas");
    el.width = 120;
    el.height = 80;
    const ctx = el.getContext("2d");
    if (!ctx) throw new Error("no canvas");
    ctx.fillStyle = "#d52b1e";
    ctx.fillRect(0, 0, 60, 80);
    ctx.fillStyle = "#1e40d5";
    ctx.fillRect(60, 0, 60, 80);
    return el.toDataURL("image/png").split(",")[1] ?? "";
  });
  return Buffer.from(sBase64, "base64");
}

test("Theme presets recolour the app (also before the first paint); a background image shows behind the timer", async ({ page }) => {
  await openSettings(page, "Appearance");
  const html = page.locator("html");
  await page.getByTestId("theme-presets").getByRole("radio", { name: /Swisscubing/ }).click();
  await expect(page.getByTestId("theme-presets").getByRole("radio", { name: /Swisscubing/ })).toHaveAttribute("aria-checked", "true");
  const accent = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--color-gradient-to").trim());
  await expect.poll(accent).toBe("#d52b1e");
  await page.waitForLoadState("networkidle");
  await page.reload();
  await expect.poll(accent).toBe("#d52b1e");

  // Background image: chosen here, shown on the timer only (default), with translucent cards.
  await page.getByTestId("bg-file").setInputFiles({ name: "bg.png", mimeType: "image/png", buffer: await pngBuffer(page) });
  await expect(page.getByRole("button", { name: "Remove Image" })).toBeVisible();
  await expect(page.getByTestId("bg-layer")).toHaveCount(0);
  await page.getByRole("link", { name: "Timer" }).click();
  await expect(page.getByTestId("bg-layer")).toBeVisible();
  await expect(html).toHaveAttribute("data-bg-on", "");
  // After a reload the stored picture comes back.
  await page.reload();
  await expect(page.getByTestId("bg-layer")).toBeVisible();
  // iOS picks the status bar's colour when the frame of a tab appears: filled and opaque from the first moment.
  await page.evaluate(() => {
    const aSeen: string[] = [];
    (window as unknown as { aSeen: string[] }).aSeen = aSeen;
    new MutationObserver(() => {
      const elFrame = document.querySelector(".page-frame");
      if (!elFrame || aSeen.length > 0) return;
      let nOpacity = 1;
      for (let el: Element | null = elFrame; el; el = el.parentElement) nOpacity *= Number(getComputedStyle(el).opacity);
      aSeen.push(`${getComputedStyle(elFrame).backgroundColor === getComputedStyle(document.documentElement).backgroundColor} ${nOpacity}`);
    }).observe(document.body, { childList: true, subtree: true });
  });
  await page.getByRole("link", { name: "Times" }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { aSeen: string[] }).aSeen)).toEqual(["true 1"]);
  // Then a strip in the page's colour for a moment, so that iOS looks again; never over the timer.
  const strip = page.getByTestId("status-bar-refresh");
  await expect(strip).toHaveCount(1);
  expect(await strip.evaluate((el) => getComputedStyle(el).backgroundColor === getComputedStyle(document.documentElement).backgroundColor && document.elementFromPoint(innerWidth / 2, 4) === el)).toBe(true);
  await expect(strip).toHaveCount(0);
  await openSettings(page, "Appearance");
  await expect(page.getByTestId("bg-layer")).toHaveCount(0);
  await page.getByLabel("Show On").selectOption("all");
  await expect(page.getByTestId("bg-layer")).toBeVisible();
  await page.getByRole("button", { name: "Remove Image" }).click();
  await expect(page.getByTestId("bg-layer")).toHaveCount(0);
  await expect(html).not.toHaveAttribute("data-bg-on", /.*/);

  // A file that is not a picture is refused.
  await page.getByTestId("bg-file").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
  await expect(page.getByText("That file is not a picture.")).toBeVisible();

  await page.getByRole("button", { name: "Reset Appearance Settings" }).click();
  await expect.poll(accent).toBe("#365deb");
});

test("Haptic Feedback: only shown on touch devices whose browser can vibrate, the saved value stays", async ({ page, isMobile }) => {
  const toggle = page.getByLabel("Haptic Feedback", { exact: true });
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, "vibrate", { value: () => true, configurable: true }));
  await page.goto("/settings#general");
  await expect(page.getByLabel("Show Solve Deletion Prompt", { exact: true })).toBeVisible();
  await expect(toggle).toHaveCount(isMobile ? 1 : 0);
  if (isMobile) await expect(toggle).toBeChecked();

  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, "vibrate", { value: undefined, configurable: true }));
  await page.reload();
  await expect(page.getByLabel("Show Solve Deletion Prompt", { exact: true })).toBeVisible();
  await expect(toggle).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("timeroni.settings.v1") ?? "")).not.toContain('"bHaptics":false');
});
