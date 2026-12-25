import { expect, test } from "@playwright/test";
import { expectPhase, openTimer, pointer } from "./helpers";

test.use({ storageState: { cookies: [], origins: [] } });

test("Christmas popup: once on 25 December, confetti above it, then the timer works", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-25T12:00:00"));
  await openTimer(page);
  const popup = page.getByRole("dialog", { name: "Merry Christmas!" });
  await expect(popup).toBeVisible();
  await popup.getByRole("button", { name: /Christmas present/ }).click();
  await expect(page.getByTestId("confetti")).toBeVisible();
  await popup.getByRole("button", { name: "Back to cubing" }).click();
  await expect(popup).toBeHidden();
  await pointer(page, "pointerdown");
  await expectPhase(page, "ready");
  await pointer(page, "pointerup");
  await expectPhase(page, "running");

  await page.reload();
  await expectPhase(page, "idle");
  await page.waitForTimeout(2500);
  await expect(popup).toBeHidden();
});

test("no Christmas popup on other days", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-26T12:00:00"));
  await openTimer(page);
  await page.waitForTimeout(2500);
  await expect(page.getByRole("dialog", { name: "Merry Christmas!" })).toBeHidden();
});
