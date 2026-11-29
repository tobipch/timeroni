import { expect, test } from "@playwright/test";
import { consoleProblems, expectPhase, openTimer } from "./helpers";

test.skip(({ isMobile }) => isMobile, "keyboard control is a desktop feature");

test("space hold starts, any key stops", async ({ page }) => {
  await openTimer(page);
  await page.keyboard.down("Space");
  await page.waitForTimeout(100);
  await page.keyboard.up("Space");
  await expectPhase(page, "idle");

  await page.keyboard.down("Space");
  await expectPhase(page, "ready");
  await page.keyboard.up("Space");
  await expectPhase(page, "running");
  await page.waitForTimeout(200);
  await page.keyboard.down("KeyA");
  await expectPhase(page, "stopped");
  await page.keyboard.up("KeyA");
  await expectPhase(page, "result");
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 1");
  expect(consoleProblems(page)).toEqual([]);
});
