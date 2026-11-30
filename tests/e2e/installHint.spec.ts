import { expect, test } from "@playwright/test";
import { openTimer } from "./helpers";

test("iOS install hint: only on the timer screen, dismissable for good", async ({ page, browserName, isMobile }) => {
  await openTimer(page);
  const hint = page.getByTestId("install-hint");
  if (!(browserName === "webkit" && isMobile)) {
    await expect(hint).toHaveCount(0);
    return;
  }
  await expect(hint).toBeVisible();
  await page.getByRole("link", { name: "Times" }).click();
  await expect(hint).toHaveCount(0);
  await page.getByRole("link", { name: "Timer" }).click();
  await hint.getByRole("button", { name: "Dismiss" }).click();
  await expect(hint).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("session-picker")).not.toHaveText("Loading...");
  await expect(hint).toHaveCount(0);
});
