import { expect, test, type Page } from "@playwright/test";

async function tapTitle(page: Page, nTaps: number) {
  await page.getByRole("heading", { name: "About", exact: true }).click({ clickCount: nTaps });
}

/** Easter egg "13 Sterne": 13 quick taps on the title of Settings > About. */
test("13 taps on the About title show numbers as emojis, 13 more bring them back", async ({ page }) => {
  const aErrors: string[] = [];
  page.on("pageerror", (error) => {
    // WebKit reports link prefetches cut off by page.goto as page errors.
    if (!/_rsc=\S+ due to access control checks/.test(error.message)) aErrors.push(error.message);
  });
  await page.goto("/settings#about");
  const license = page.getByText("GNU General Public License");
  await tapTitle(page, 12);
  await expect(license).toContainText("v3.0");
  await page.waitForTimeout(1100);
  await tapTitle(page, 13);
  await expect(license).toContainText("v\u{1F377}.\u{1F483}\u{1F3FC}");

  await page.goto("/");
  await expect(page.getByTestId("time")).toHaveText("\u{1F483}\u{1F3FC}.\u{1F483}\u{1F3FC}\u{1F483}\u{1F3FC}\u{1F483}\u{1F3FC}");

  await page.goto("/settings#about");
  await expect(license).toContainText("v\u{1F377}.\u{1F483}\u{1F3FC}");
  await tapTitle(page, 13);
  await expect(license).toContainText("v3.0");
  await page.goto("/");
  await expect(page.getByTestId("time")).toHaveText("0.000");
  expect(aErrors).toEqual([]);
});
