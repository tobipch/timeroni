import { expect, test, type Page } from "@playwright/test";
import { consoleProblems, openTimer } from "./helpers";

/** Only the test that blocks service workers logs these. */
const RE_BLOCKED_WORKER = /^(Service Worker registration blocked by Playwright|\[pwa\] Service worker registration failed: .*)$/;

test.beforeEach(async ({ page }) => {
  await openTimer(page);
});

test.afterEach(async ({ page }) => {
  expect(consoleProblems(page).filter((s) => !RE_BLOCKED_WORKER.test(s))).toEqual([]);
});

/** One-finger swipe on the practice field (down and up only; the field reads the distance at release). */
async function swipeField(page: Page, nDx: number, nDy: number, aIds = [11]) {
  await page.evaluate(
    ({ nDx, nDy, aIds }) => {
      const el = document.querySelector("[data-testid=try-field]");
      if (!el) throw new Error("try field missing");
      const fire = (type: string, nId: number, nStep: number) =>
        el.dispatchEvent(new PointerEvent(type, { pointerId: nId, pointerType: "touch", isPrimary: nId === aIds[0], button: 0, bubbles: true, cancelable: true, clientX: 140 + nDx * nStep, clientY: 200 + nDy * nStep }));
      for (const nId of aIds) fire("pointerdown", nId, 0);
      for (const nId of aIds) fire("pointerup", nId, 1);
    },
    { nDx, nDy, aIds },
  );
}

async function openTutorials(page: Page) {
  await page.getByRole("link", { name: "Settings" }).click();
  await page.getByTestId("tutorials-row").click();
  await expect(page.getByRole("heading", { level: 1, name: "Tutorials" })).toBeVisible();
}

test("Tutorials: story cards move only on a tap, Try it practices the gesture, progress is kept", async ({ page }) => {
  await openTutorials(page);
  // Inspection is off by default: no inspection card (user request 2026-12-21).
  await expect(page.getByTestId("tutorial-row-basics")).toContainText("7 cards, about 1 min");
  await page.getByTestId("tutorial-row-basics").click();
  const viewer = page.getByTestId("story-viewer");
  await expect(viewer).toContainText("Basics 1 of 7");
  await expect(viewer.getByRole("heading", { name: "Start and stop" })).toBeVisible();
  // Nothing moves on by itself.
  await page.waitForTimeout(1500);
  await expect(viewer).toContainText("Basics 1 of 7");

  await viewer.getByRole("button", { name: "Next card" }).click();
  await viewer.getByRole("button", { name: "Next card" }).click();
  await expect(viewer.getByRole("heading", { name: "Penalties" })).toBeVisible();
  await viewer.getByRole("button", { name: "Previous card" }).click();
  await expect(viewer.getByRole("heading", { name: "Swipe on the timer" })).toBeVisible();

  // Try it: swipe left and right on the practice field.
  await viewer.getByRole("button", { name: "Try it" }).click();
  await expect(viewer.getByRole("heading", { name: "Your turn" })).toBeVisible();
  await swipeField(page, -90, 0);
  await expect(page.getByTestId("try-done")).toHaveCount(0);
  await swipeField(page, 90, 0);
  await expect(page.getByTestId("try-done")).toHaveText("Well done");
  await viewer.getByRole("button", { name: "Next", exact: true }).click();
  await expect(viewer.getByRole("heading", { name: "Penalties" })).toBeVisible();

  // Penalties: swipe down, pick DNF, then a two-finger tap.
  await viewer.getByRole("button", { name: "Try it" }).click();
  await swipeField(page, 0, 90);
  await viewer.getByRole("button", { name: "+2" }).click();
  await expect(page.getByTestId("try-field")).toContainText("13.482+");
  await swipeField(page, 0, 0, [21, 22]);
  await expect(page.getByTestId("try-field")).toContainText("DNF");
  await expect(page.getByTestId("try-done")).toBeVisible();
  await viewer.getByRole("button", { name: "Back" }).click();

  // X closes; the list shows how far the tutorial got and the next open starts there.
  await viewer.getByRole("button", { name: "Close" }).click();
  await expect(viewer).toHaveCount(0);
  await expect(page.getByTestId("tutorial-row-basics")).toContainText("3 seen");
  await page.getByTestId("tutorial-row-basics").click();
  await expect(viewer).toContainText("Basics 4 of 7");
  // Android / browser Back closes the cards too.
  await page.goBack();
  await expect(viewer).toHaveCount(0);
  await expect(page).toHaveURL(/\/settings#tutorials$/);

  // The last card finishes the tutorial; a finished one shows a check.
  await page.reload();
  await page.getByTestId("tutorial-row-advanced").click();
  // Each Advanced card says where to find it.
  await expect(page.getByTestId("story-where")).toHaveText("SettingsGeneralTimer ModeTyping");
  for (let i = 0; i < 8; i++) await viewer.getByRole("button", { name: "Next card" }).click();
  await expect(viewer).toContainText("Advanced 9 of 9");
  await viewer.getByRole("button", { name: "Finish", exact: true }).click();
  await expect(viewer).toHaveCount(0);
  await expect(page.getByTestId("tutorial-row-advanced").getByLabel("Seen")).toBeVisible();
});

test("Tutorials: Try it with the real timer, and the gestures page", async ({ page }) => {
  await openTutorials(page);
  await page.getByTestId("tutorial-row-basics").click();
  const viewer = page.getByTestId("story-viewer");
  await viewer.getByRole("button", { name: "Try it" }).click();
  const field = page.getByTestId("try-field");
  const fire = (type: string) =>
    page.evaluate((type) => {
      document.querySelector("[data-testid=try-field]")?.dispatchEvent(new PointerEvent(type, { pointerId: 31, pointerType: "touch", isPrimary: true, button: 0, bubbles: true, cancelable: true }));
    }, type);
  await fire("pointerdown");
  await page.waitForTimeout(700);
  await fire("pointerup");
  await page.waitForTimeout(300);
  await fire("pointerdown");
  await fire("pointerup");
  await expect(page.getByTestId("try-done")).toBeVisible();
  await expect(field).toContainText(/0\.[1-9]\d\d|[1-9]\.\d{3}/);
  // Swipe down closes the cards (not while practising).
  await viewer.getByRole("button", { name: "Back" }).click();
  await page.evaluate(() => {
    const el = document.querySelector("[data-testid=story-viewer]");
    const fire = (type: string, nY: number) => el?.dispatchEvent(new PointerEvent(type, { pointerId: 41, pointerType: "touch", isPrimary: true, bubbles: true, cancelable: true, clientX: 200, clientY: nY }));
    fire("pointerdown", 200);
    fire("pointermove", 260);
    fire("pointerup", 360);
  });
  await expect(viewer).toHaveCount(0);

  await page.getByTestId("gestures-row").click();
  await expect(page.getByRole("heading", { level: 1, name: "Gestures" })).toBeVisible();
  const gestures = page.getByTestId("gestures");
  await expect(gestures.getByRole("heading", { level: 2 })).toHaveText(["Timer", "Scramble", "Times", "Sessions and Stats"]);
  await expect(gestures).toContainText("Two-finger tapDNF or OK");
  await expect(gestures).not.toContainText("Keyboard");
  await page.getByRole("button", { name: "Tutorials", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Tutorials" })).toBeVisible();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByTestId("settings-groups")).toBeVisible();
});

test.describe("with a mocked account", () => {
  // WebKit sends /api/account through the service worker, past the mock (as in syncNudge.spec).
  test.use({ serviceWorkers: "block" });

  test("Setup: options side by side apply at once, summary jumps back, WCA Sync is suggested last", async ({ page }) => {
    // A sync server that is set up, with nobody signed in.
    await page.route("**/api/account", (route) => route.fulfill({ json: { bConfigured: true, user: null } }));
    await page.reload();
    await openTutorials(page);
    await page.getByTestId("tutorial-row-setup").click();
    const setup = page.getByTestId("setup-viewer");
    await expect(setup.getByRole("heading", { name: "How do you time?" })).toBeVisible();
    await expect(page.getByTestId("setup-option-phone")).toHaveAttribute("aria-pressed", "true");
    await setup.getByRole("button", { name: "Next" }).click();

    await expect(setup.getByRole("heading", { name: "Inspection?" })).toBeVisible();
    await expect(page.getByTestId("setup-option-off")).toHaveAttribute("aria-pressed", "true");
    await page.getByTestId("setup-option-on").click();
    await expect(page.getByTestId("setup-option-on")).toHaveAttribute("aria-pressed", "true");
    for (let i = 0; i < 4; i++) await setup.getByRole("button", { name: "Next" }).click();
    await expect(setup.getByRole("heading", { name: "Scramble picture" })).toBeVisible();
    await page.getByTestId("setup-option-none").click();
    await setup.getByRole("button", { name: "Next" }).click();
    await setup.getByRole("button", { name: "Next" }).click();

    const summary = page.getByTestId("setup-summary");
    await expect(summary).toContainText("InspectionOn");
    await expect(summary).toContainText("Scramble pictureNone");
    await summary.getByRole("button", { name: /Hold before start/ }).click();
    await expect(setup.getByRole("heading", { name: "Hold before start" })).toBeVisible();
    await page.getByTestId("setup-option-0").click();
    for (let i = 0; i < 5; i++) await setup.getByRole("button", { name: "Next" }).click();
    await expect(summary).toContainText("Hold before startInstant");
    await setup.getByRole("button", { name: "Next" }).click();

    await expect(page.getByTestId("setup-sync")).toContainText("Keep your solves safe");
    await setup.getByRole("button", { name: "Set up WCA Sync" }).click();
    await expect(page).toHaveURL(/\/settings#sync$/);
    await expect(page.getByRole("heading", { level: 1, name: "WCA Sync" })).toBeVisible();

    // Back from WCA Sync returns to the Settings list (the setup was replaced). The answers are real settings.
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await expect(page).toHaveURL(/\/settings$/);
    await page.getByTestId("settings-groups").getByRole("button", { name: "General", exact: true }).click();
    await expect(page.getByLabel("Use Inspection", { exact: true })).toBeChecked();
    await expect(page.getByLabel("Show draw scramble on timer", { exact: true })).not.toBeChecked();
    await expect(page.getByText("Hold Down Time: 0.00 s")).toBeVisible();
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByTestId("tutorials-row").click();
    await expect(page.getByTestId("tutorial-row-setup").getByLabel("Seen")).toBeVisible();
    // With inspection on, Basics has its inspection card; signed out, it keeps the sync card.
    await expect(page.getByTestId("tutorial-row-basics")).toContainText("8 cards");
  });
});

/** Makes the page look like the installed app (Safari's flag; Chromium reads display-mode too). */
async function asInstalledApp(page: Page) {
  await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
  await page.reload();
  await expect(page.getByTestId("session-picker")).not.toHaveText("Loading...");
}

test("Installed app: the Setup banner opens the Setup, which ends with Basics; Back returns to the timer", async ({ page }) => {
  await asInstalledApp(page);
  const hint = page.getByTestId("setup-hint");
  await expect(hint).toContainText("Set up Timeroni to your liking");
  await expect(page.getByTestId("install-hint")).toHaveCount(0);
  await hint.getByRole("button", { name: "Start" }).click();
  const setup = page.getByTestId("setup-viewer");
  await expect(setup.getByRole("heading", { name: "How do you time?" })).toBeVisible();
  // 7 questions and the summary; no sync card without a sync server.
  for (let i = 0; i < 4; i++) await setup.getByRole("button", { name: "Next" }).click();
  await expect(setup.getByRole("heading", { name: "Decimals" })).toBeVisible();
  await page.getByTestId("setup-option-2").click();
  for (let i = 0; i < 4; i++) await setup.getByRole("button", { name: "Next" }).click();
  await expect(page.getByTestId("setup-basics")).toContainText("Learn the basics");
  await setup.getByRole("button", { name: "Watch Basics" }).click();
  const viewer = page.getByTestId("story-viewer");
  await expect(viewer).toContainText("Basics 1 of 7");
  // Times follow "Times Displayed To" (2 decimals were picked).
  await expect(viewer).toContainText("ao511.42");
  await expect(viewer).not.toContainText(/\d\.\d{3}/);
  await viewer.getByRole("button", { name: "Close" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId("scramble")).toBeVisible();
  // The Setup was opened: no banner any more.
  await expect(hint).toHaveCount(0);
});

test("Installed app: X snoozes the Setup banner; it never shows in the browser tab", async ({ page }) => {
  await expect(page.getByTestId("setup-hint")).toHaveCount(0);
  await asInstalledApp(page);
  const hint = page.getByTestId("setup-hint");
  await hint.getByRole("button", { name: "Dismiss" }).click();
  await expect(hint).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("session-picker")).not.toHaveText("Loading...");
  await expect(hint).toHaveCount(0);
  const n = await page.evaluate(() => (JSON.parse(localStorage.getItem("timeroni.settings.v1") ?? "{}") as { nSetupHintDismissals: number }).nSetupHintDismissals);
  expect(n).toBe(1);
});

test("Tools: one tutorial per tool, each says where the tool is", async ({ page }) => {
  await openTutorials(page);
  const tools = page.getByTestId("tool-tutorials");
  await expect(tools.getByRole("button")).toHaveCount(11);
  await page.getByTestId("tutorial-row-tool-calculator").click();
  const viewer = page.getByTestId("story-viewer");
  await expect(viewer).toContainText("Calculator 1 of 1");
  await expect(page.getByTestId("story-where")).toHaveText("SessionsToolsCalculator");
  await viewer.getByRole("button", { name: "Finish", exact: true }).click();
  await expect(page.getByTestId("tutorial-row-tool-calculator").getByLabel("Seen")).toBeVisible();

  await page.getByTestId("tutorial-row-tool-algs").click();
  await expect(viewer).toContainText("Alg Trainer 1 of 4");
  await viewer.getByRole("button", { name: "Next card" }).click();
  await expect(viewer.getByRole("heading", { name: "Train" })).toBeVisible();
  await page.goBack();
  await expect(viewer).toHaveCount(0);
  await expect(page).toHaveURL(/\/settings#tutorials$/);
});
