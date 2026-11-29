import { expect, test } from "@playwright/test";
import { consoleProblems, openTimer } from "./helpers";

test.afterEach(async ({ page }) => {
  expect(consoleProblems(page)).toEqual([]);
});


test("appearance follows the system and can be overridden before the first paint", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await openTimer(page);
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(240, 242, 250)");

  await page.getByRole("link", { name: "Settings" }).click();
  await page.getByLabel("Override System Appearance").check();
  await expect(page.getByLabel("Dark Mode")).toBeChecked();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(0, 0, 0)");

  // The inline script applies the stored override before React hydrates.
  await page.reload();
  expect(await page.locator("html").getAttribute("data-theme")).toBe("dark");
  await page.getByLabel("Dark Mode").uncheck();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.getByLabel("Override System Appearance").uncheck();
  await expect(page.locator("html")).not.toHaveAttribute("data-theme", /.+/);
});

test("tab bar marks the current tab", async ({ page }) => {
  await openTimer(page);
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("link", { name: "Timer" })).toHaveAttribute("aria-current", "page");
  await nav.getByRole("link", { name: "Stats" }).click();
  await expect(nav.getByRole("link", { name: "Stats" })).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link", { name: "Timer" })).not.toHaveAttribute("aria-current", "page");
});
