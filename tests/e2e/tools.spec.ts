import { expect, test, type Page } from "@playwright/test";
import { consoleProblems, format, openTimer } from "./helpers";

test.beforeEach(async ({ page }) => {
  await openTimer(page);
  await page.getByRole("link", { name: "Sessions" }).click();
  await page.getByRole("link", { name: "Tools" }).click();
  await expect(page.getByRole("heading", { name: "Tools" })).toBeVisible();
});

test.afterEach(async ({ page }) => {
  expect(consoleProblems(page)).toEqual([]);
});

async function surfacePointer(page: Page, type: "pointerdown" | "pointerup"): Promise<number> {
  return page.evaluate((sType) => {
    const el = document.querySelector("[data-testid=timer-only-surface]");
    if (!el) throw new Error("timer only surface missing");
    const event = new PointerEvent(sType, { pointerId: 1, pointerType: "touch", isPrimary: true, button: 0, bubbles: true, cancelable: true });
    el.dispatchEvent(event);
    return event.timeStamp;
  }, type);
}

test("timer only times a solve and records nothing", async ({ page }) => {
  await page.getByRole("button", { name: /Timer Only/ }).click();
  const root = page.getByTestId("timer-only");
  await surfacePointer(page, "pointerdown");
  await expect(root).toHaveAttribute("data-phase", "ready");
  const nStart = await surfacePointer(page, "pointerup");
  await expect(root).toHaveAttribute("data-phase", "running");
  await page.waitForTimeout(300);
  const nStop = await surfacePointer(page, "pointerdown");
  await surfacePointer(page, "pointerup");
  await expect(root).toHaveAttribute("data-phase", "result");
  await expect(root.getByTestId("time")).toHaveText(format(nStop - nStart));
  await root.getByRole("button", { name: "Close" }).click();
  await expect(root).toHaveCount(0);

  // Nothing was saved to the session.
  await page.getByRole("link", { name: "Timer" }).click();
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 0");
});

test("scramble only shows one scramble, a tap gives the next one", async ({ page }) => {
  await page.getByRole("button", { name: /Scramble Only/ }).click();
  const text = page.getByTestId("scramble-only-text");
  await expect(text).toBeVisible({ timeout: 20_000 });
  const sFirst = await text.textContent();
  await page.getByRole("button", { name: "Next scramble" }).click();
  await expect(text).not.toHaveText(sFirst ?? "", { timeout: 20_000 });

  await page.getByLabel("Puzzle").selectOption({ label: "Pyraminx" });
  // Pyraminx scrambles end with tip moves in lower case (or plain face moves): no wide 3x3 moves.
  await expect(text).toHaveText(/^[RLUBrlub' ]+$/, { timeout: 20_000 });
});

test("scramble generator makes the requested number of scrambles", async ({ page }) => {
  await page.getByRole("button", { name: /Scramble Generator/ }).click();
  const tool = page.getByTestId("scramble-generator");
  const count = tool.getByLabel("Number of scrambles");
  await count.fill("6000");
  await expect(count).toHaveValue("");
  await count.fill("3");
  await tool.getByRole("button", { name: "Generate!" }).click();
  await expect(tool.getByText("Success!")).toBeVisible({ timeout: 30_000 });
  await expect(tool.getByTestId("generated-scrambles").getByRole("listitem")).toHaveCount(3);
  await expect(tool.getByRole("progressbar", { name: "Progress" })).toHaveAttribute("aria-valuenow", "3");
  await expect(count).toBeDisabled();
  await expect(tool.getByRole("button", { name: "Share" })).toBeVisible();
});

test("calculator: average with trimmed times, penalties, edit and mean", async ({ page }) => {
  await page.getByRole("button", { name: /Calculator/ }).click();
  const tool = page.getByTestId("calculator");
  const time = tool.getByLabel("Time", { exact: true });
  for (const sTime of ["1000", "1200", "1100", "1300", "900"]) {
    await expect(tool.getByText(/^SOLVE \d$/)).toBeVisible();
    await time.fill(sTime);
    await time.press("Enter");
  }
  await expect(tool.getByTestId("calculator-result")).toHaveText("= 11.000");
  await expect(tool.getByTestId("calculator-solve").nth(3)).toHaveText(/^\(13\.000\)/);
  await expect(tool.getByTestId("calculator-solve").nth(4)).toHaveText(/^\(9\.000\)/);

  // 12.00 becomes DNF: trimmed as the worst, ao5 (10 + 11 + 13) / 3.
  await tool.getByRole("button", { name: "Options for time 2" }).click();
  await tool.getByRole("button", { name: "DNF" }).click();
  await expect(tool.getByTestId("calculator-result")).toHaveText("= 11.333");

  // Edit time 1 to 14.00.
  await tool.getByRole("button", { name: "Options for time 1" }).click();
  await tool.getByRole("button", { name: "Edit time 1" }).click();
  await expect(tool.getByText("EDITING SOLVE 1")).toBeVisible();
  await time.fill("1400");
  await time.press("Enter");
  await expect(tool.getByTestId("calculator-result")).toHaveText("= 12.667");

  // Mean of the 5: DNF.
  await tool.getByLabel("Calculator type").selectOption("mean");
  await expect(tool.getByTestId("calculator-result")).toHaveText("= DNF");

  await tool.getByRole("button", { name: "Start Over" }).click();
  await expect(tool.getByTestId("calculator-solve")).toHaveCount(0);
  await expect(tool.getByText("SOLVE 1")).toBeVisible();
});
