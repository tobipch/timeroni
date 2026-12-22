import { expect, test, type Page } from "@playwright/test";
import { createSession, openTimer, seedSolves, setSetting } from "./helpers";

/* Bug hunt 2026-12-17: regressions found on phones (iPhone / Android), one test each. */

async function openQuickSwitch(page: Page) {
  // A right click is the desktop long press (useLongPress).
  await page.getByRole("link", { name: "Sessions" }).click({ button: "right" });
  await expect(page.getByTestId("session-quick-switch")).toBeVisible();
}

test("Times: a phase filter and a selection do not follow into another session", async ({ page }) => {
  await openTimer(page);
  await seedSolves(page, [9000, 10000, 11000, 12000, 13000]);
  await createSession(page, "MP", "Multiphase");
  await page.getByRole("link", { name: "Times" }).click();
  await page.getByRole("button", { name: "Sort and filter" }).click();
  const menu = page.getByTestId("sort-menu");
  await menu.getByRole("button", { name: "Phase 2" }).click();
  await menu.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await openQuickSwitch(page);
  await page.getByTestId("session-quick-switch").getByRole("button", { name: /^Session 1,/ }).click();
  const list = page.getByRole("list", { name: "Solves" });
  await expect(list.getByRole("button", { name: /^9\.000/ })).toBeVisible();
  await expect(list.getByText("DNF")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Times");
});

test("landscape phone: the scramble stays visible above the time", async ({ page }) => {
  await page.setViewportSize({ width: 750, height: 342 });
  await openTimer(page);
  const scramble = await page.getByTestId("scramble").boundingBox();
  const time = await page.getByTestId("time").boundingBox();
  expect(scramble && time).toBeTruthy();
  if (!scramble || !time) return;
  expect(scramble.height).toBeGreaterThan(20);
  expect(scramble.y).toBeGreaterThanOrEqual(0);
  expect(scramble.y + scramble.height).toBeLessThanOrEqual(time.y + 1);
});

test("narrow phone: a long time shrinks to fit the screen", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await openTimer(page);
  // 123:45.678 (a long big-cube or BLD attempt) is 10 characters wide.
  await seedSolves(page, [123 * 60_000 + 45_678]);
  const time = page.getByTestId("time");
  await expect(time).toHaveText("123:45.678");
  const box = await time.boundingBox();
  expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
  expect((box?.x ?? 0) + (box?.width ?? 999)).toBeLessThanOrEqual(320);
});

test("the quick switch closes when the page changes (Android back gesture)", async ({ page }) => {
  await openTimer(page);
  await page.getByRole("link", { name: "Times" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Times");
  await openQuickSwitch(page);
  await page.goBack();
  await expect(page.getByTestId("timer-root")).toBeVisible();
  await expect(page.getByTestId("session-quick-switch")).toHaveCount(0);
  await expect(page.getByTestId("quick-switch-backdrop")).toHaveCount(0);
});

test.describe("iPhone Safari (not installed)", () => {
  test.use({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" });

  test("the install hint never covers the quick switch", async ({ page }) => {
    await openTimer(page);
    await expect(page.getByTestId("install-hint")).toBeVisible();
    await openQuickSwitch(page);
    await page.getByTestId("session-quick-switch").getByRole("button", { name: "New" }).click({ timeout: 5000 });
    await expect(page.getByRole("dialog", { name: "Add New Session" })).toBeVisible();
  });
});

/* Bug hunt round 2 (2026-12-17). */

test("Back closes an open tool and the Times selection instead of leaving the page", async ({ page }) => {
  await openTimer(page);
  await page.goto("/tools");
  await page.getByRole("button", { name: /^Calculator/ }).click();
  await expect(page.getByRole("heading", { name: "Calculator" })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/tools$/);
  await expect(page.getByRole("heading", { level: 1, name: "Tools" })).toBeVisible();
  await page.goto("/times");
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Select Solves");
  await page.goBack();
  await expect(page).toHaveURL(/\/times$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Times");
});

test("a double tap on Create makes one session", async ({ page }) => {
  await openTimer(page);
  await page.getByRole("link", { name: "Sessions" }).click();
  await page.getByRole("button", { name: "New Session" }).click();
  await page.getByRole("dialog", { name: "Add New Session" }).getByRole("button", { name: "Standard Session", exact: true }).click();
  await page.getByLabel("Session Name").fill("Twice");
  await page.getByRole("button", { name: "Create" }).dblclick();
  await expect(page.getByRole("button", { name: /^Twice,/ })).toHaveCount(1);
});

test("small phone: a 7x7 scramble shrinks and starts below the header", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await openTimer(page);
  const nDefaultPx = await page.getByTestId("scramble").evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  await createSession(page, "Big", "Standard", "7x7");
  const scramble = page.getByTestId("scramble");
  await expect(scramble).not.toHaveText(/Generating/, { timeout: 30_000 });
  const nPx = await scramble.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(nPx).toBeLessThan(nDefaultPx);
  const area = await page.getByTestId("scramble-area").boundingBox();
  const box = await scramble.boundingBox();
  expect(box?.y ?? -1).toBeGreaterThanOrEqual((area?.y ?? 0) - 1);
});

test("typing mode: a long scramble starts at the top, below the header", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await openTimer(page);
  await setSetting(page, "Timer Mode", "Typing");
  await createSession(page, "Big", "Standard", "7x7");
  const scramble = page.getByTestId("scramble");
  await expect(scramble).not.toHaveText(/Generating/, { timeout: 30_000 });
  const header = await page.getByTestId("session-pill").boundingBox();
  const box = await scramble.boundingBox();
  expect((box?.y ?? 0) + 1).toBeGreaterThanOrEqual((header?.y ?? 0) + (header?.height ?? 0));
});

test("multiphase on a phone: the solve count stays beside a long session name", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openTimer(page);
  await createSession(page, "3BLD v7.3 Super long name", "Multiphase", "3BLD");
  const count = page.getByTestId("header-solve-count");
  await expect(count).toHaveText("0 solves");
  await expect(count).toBeInViewport({ ratio: 1 });
  const pill = page.getByTestId("session-pill");
  const short = pill.getByText("2 Ph", { exact: true });
  await expect(short).toBeVisible();
  // The count is always visible, also on the smallest phones.
  await page.setViewportSize({ width: 320, height: 568 });
  await expect(count).toBeInViewport({ ratio: 1 });
  // The widest phones are 430 px: still the short form only.
  await page.setViewportSize({ width: 430, height: 932 });
  await expect(short).toBeVisible();
  expect((await pill.getByText("PHASES: 2").boundingBox())?.width).toBeLessThanOrEqual(1);
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(short).toBeHidden();
  await expect(count).toBeInViewport({ ratio: 1 });
});
