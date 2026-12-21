import { expect, test } from "@playwright/test";
import { consoleProblems, createSession, openTimer } from "./helpers";

// FMC and MultiBLD are not timed (user request): the result is entered, an optional clock counts.

test("FMC: move count entry, solution check, clock and moves in the stats", async ({ page }) => {
  await openTimer(page);
  await createSession(page, "Fewest", "Standard", "FMC");
  await expect(page.getByTestId("fmc-entry")).toBeVisible();
  await expect(page.getByTestId("timer-surface")).toHaveCount(0);

  // A solution that is not WCA notation is flagged; a valid one fills the count.
  const solution = page.getByLabel("Solution");
  await solution.fill("R M U");
  await expect(page.getByTestId("fmc-solution-note")).toContainText("Not allowed here: M");
  await solution.fill("R U F' x D2");
  await expect(page.getByTestId("fmc-solution-note")).toContainText("4 moves");
  await expect(page.getByTestId("fmc-solution-note")).toContainText("does not solve the scramble");
  await expect(page.locator("#fmc-moves")).toHaveValue("4");

  await page.locator("#fmc-moves").fill("28");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByTestId("fmc-last")).toHaveText("Last: 28 moves");
  await page.locator("#fmc-moves").fill("31");
  await page.locator("#fmc-moves").press("Enter");
  await expect(page.getByTestId("fmc-last")).toHaveText("Last: 31 moves");

  // The one-hour clock covers the screen and can be cancelled.
  await page.getByTestId("clock-start").click();
  await expect(page.getByTestId("event-clock-time")).toHaveText(/^(60:00|59:5\d)$/);
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByTestId("event-clock")).toHaveCount(0);

  await page.getByRole("link", { name: "Times" }).click();
  await expect(page.getByRole("button", { name: "31", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Stats" }).click();
  await expect(page.getByTestId("current-mean")).toHaveText("29.50");
  expect(consoleProblems(page)).toEqual([]);
});

test("MultiBLD: scrambles per cube, points and DNF preview, result in times and stats", async ({ page }) => {
  await openTimer(page);
  await createSession(page, "Multi", "Standard", "MultiBLD");
  await expect(page.getByTestId("multi-entry")).toBeVisible();

  await page.getByRole("button", { name: "Cubes minus one" }).click();
  await page.getByRole("button", { name: "Cubes minus one" }).click();
  await page.getByRole("button", { name: "Cubes minus one" }).click();
  await expect(page.locator("#multi-attempted")).toHaveValue("2");
  // Up to 100 cubes can be typed (user request); more is clamped.
  await page.locator("#multi-attempted").fill("150");
  await expect(page.locator("#multi-attempted")).toHaveValue("100");
  await page.locator("#multi-attempted").fill("2");
  await expect(page.locator("#multi-attempted")).toHaveValue("2");
  await expect(page.getByTestId("multi-scrambles")).toHaveText("2 scrambles \u00b7 tap to show", { timeout: 20_000 });
  await page.getByTestId("multi-scrambles").click();
  await expect(page.getByTestId("multi-scramble-list").locator("li")).toHaveCount(2);
  await page.keyboard.press("Escape");

  await page.locator("#multi-solved").fill("1");
  await page.locator("#multi-time").fill("15:30");
  await expect(page.getByTestId("multi-preview")).toContainText("DNF");
  await page.getByRole("button", { name: "Cubes plus one" }).click();
  await page.getByRole("button", { name: "Cubes plus one" }).click();
  await page.locator("#multi-solved").fill("4");
  await page.locator("#multi-time").fill("45:00");
  await expect(page.getByTestId("multi-preview")).toHaveText("Over the limit of 40:00");
  await page.locator("#multi-time").fill("38:12");
  await expect(page.getByTestId("multi-preview")).toContainText("4 points");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByTestId("multi-last")).toHaveText("Last: 4/4 38:12");
  await expect(page.getByTestId("stat-multi-best")).toHaveText("4/4 38:12");

  await page.getByRole("link", { name: "Times" }).click();
  await page.getByRole("button", { name: "4/4 38:12" }).click();
  await expect(page.getByTestId("detail-points")).toHaveText("4 points");
  await expect(page.getByRole("group", { name: "Penalty" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "Stats" }).click();
  await expect(page.getByTestId("multi-best")).toHaveText("4/4 38:12");
  await expect(page.getByTestId("multi-accuracy")).toHaveText("100.0%");
  expect(consoleProblems(page)).toEqual([]);
});
