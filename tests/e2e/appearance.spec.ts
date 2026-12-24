import { expect, test } from "@playwright/test";
import { consoleProblems, openSettings, openTimer } from "./helpers";

test.afterEach(async ({ page }) => {
  expect(consoleProblems(page)).toEqual([]);
});


test("appearance follows the system and can be overridden before the first paint", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await openTimer(page);
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(240, 242, 250)");

  await openSettings(page, "Appearance");
  const mode = page.getByRole("radiogroup", { name: "Dark or light mode" });
  await expect(mode.getByRole("radio", { name: "System" })).toBeChecked();
  await mode.getByRole("radio", { name: "Dark" }).click();
  await expect(mode.getByRole("radio", { name: "Dark" })).toBeChecked();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(0, 0, 0)");

  // The inline script applies the stored override before React hydrates.
  await page.reload();
  expect(await page.locator("html").getAttribute("data-theme")).toBe("dark");
  await expect(mode.getByRole("radio", { name: "Dark" })).toBeChecked();
  await mode.getByRole("radio", { name: "Light" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await mode.getByRole("radio", { name: "System" }).click();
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

test("Gradient: Dynamic follows the time of day (also before the first paint), Static restores the blue", async ({ page }) => {
  await openTimer(page);
  await openSettings(page, "Appearance");
  await page.getByRole("button", { name: "Gradient" }).click();
  const group = page.getByRole("radiogroup", { name: "Gradient" });
  await expect(group.getByRole("radio", { name: "STATIC GRADIENT" })).toHaveAttribute("aria-checked", "true");
  const gradientFrom = () => page.evaluate(() => document.documentElement.style.getPropertyValue("--color-gradient-from"));
  const sExpected = await page.evaluate(() => {
    const nHour = new Date().getHours();
    const aStarts = [2, 6, 8, 9, 10, 12, 14, 16, 19, 21];
    const aFrom = ["#05537a", "#007caa", "#3ec4d0", "#94d7be", "#ffd63c", "#ffc337", "#ff9528", "#f77d4f", "#d95378", "#702f86"];
    let nIndex = 9;
    if (nHour >= 2) aStarts.forEach((nStart, i) => (nIndex = nHour >= nStart ? i : nIndex));
    return aFrom[nIndex] ?? "";
  });

  await group.getByRole("radio", { name: "DYNAMIC GRADIENT" }).click();
  await expect(group.getByRole("radio", { name: "DYNAMIC GRADIENT" })).toHaveAttribute("aria-checked", "true");
  await expect.poll(gradientFrom).toBe(sExpected);
  // The inline script sets it before React runs.
  await page.waitForLoadState("networkidle");
  await page.reload({ waitUntil: "commit" });
  await page.waitForFunction(() => document.documentElement !== null);
  expect(await page.evaluate(() => document.documentElement.style.getPropertyValue("--color-gradient-from"))).toBe(sExpected);

  await page.getByRole("button", { name: "Gradient" }).click();
  await page.getByRole("radiogroup", { name: "Gradient" }).getByRole("radio", { name: "STATIC GRADIENT" }).click();
  await expect.poll(gradientFrom).toBe("");
});
