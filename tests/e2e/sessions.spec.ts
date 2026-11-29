import { expect, test, type Page } from "@playwright/test";
import { consoleProblems, createSession, expectPhase, openTimer, pointer, setSessionToggle, startSolve } from "./helpers";

async function solveOnce(page: Page) {
  await startSolve(page);
  await page.waitForTimeout(50);
  await pointer(page, "pointerdown");
  await pointer(page, "pointerup");
  await expectPhase(page, "result");
}

test.beforeEach(async ({ page }) => {
  await openTimer(page);
});

test.afterEach(async ({ page }) => {
  expect(consoleProblems(page)).toEqual([]);
});

test("times list: detail, penalty, comment, search, delete with undo", async ({ page }) => {
  await solveOnce(page);
  await solveOnce(page);
  await page.getByRole("link", { name: "Times" }).click();
  const list = page.getByRole("list", { name: "Solves" });
  await expect(list.getByRole("listitem")).toHaveCount(2);

  await list.getByRole("listitem").first().getByRole("button").click();
  const detail = page.getByTestId("solve-detail");
  await detail.getByRole("button", { name: "+2" }).click();
  await expect(detail).toContainText("+");
  await detail.getByLabel("Comment").fill("nice pll skip");
  await detail.getByRole("button", { name: "Done" }).click();
  await expect(list).toContainText("nice pll skip");

  await page.getByLabel("Search comments").fill("pll");
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await page.getByLabel("Search comments").fill("");

  await list.getByRole("listitem").first().getByRole("button").click();
  await detail.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByTestId("times-count")).toHaveText("1 solve");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByTestId("times-count")).toHaveText("2 solves");
});

test("trash: delete via selection, restore and empty", async ({ page }) => {
  await solveOnce(page);
  await solveOnce(page);
  await page.getByRole("link", { name: "Times" }).click();
  await page.getByRole("button", { name: "Select" }).click();
  const items = page.getByRole("list", { name: "Solves" }).getByRole("listitem");
  await items.nth(0).getByRole("button").click();
  await items.nth(1).getByRole("button").click();
  await page.getByTestId("selection-bar").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByTestId("times-count")).toHaveText("0 solves");

  await page.getByRole("button", { name: "Trash (2)" }).click();
  await page.getByRole("list", { name: "Solves" }).getByText("Restore").first().click();
  await expect(page.getByTestId("times-count")).toHaveText("1 solve");
  await page.getByRole("button", { name: "Empty trash" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Empty trash" }).click();
  await expect(page.getByRole("button", { name: "Trash (0)" })).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("times-count")).toHaveText("1 solve");
});

test("sessions: create, switch and move solves between them", async ({ page }) => {
  await solveOnce(page);
  await createSession(page, "OH practice", "Standard", "OH");
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 0");
  await solveOnce(page);
  await solveOnce(page);

  await page.getByRole("link", { name: "Times" }).click();
  await page.getByRole("button", { name: "Select" }).click();
  await page.getByRole("list", { name: "Solves" }).getByRole("listitem").first().getByRole("button").click();
  await page.getByLabel("Move to session").selectOption({ label: "Session 1" });
  await page.getByRole("button", { name: "Move" }).click();
  await expect(page.getByTestId("times-count")).toHaveText("1 solve");

  await page.getByRole("link", { name: "Sessions" }).click();
  await page.getByRole("button", { name: /^Session 1/ }).click();
  await expect(page.getByRole("button", { name: /^Session 1/ })).toHaveAttribute("aria-current", "true");
  await page.getByRole("link", { name: "Times" }).click();
  await expect(page.getByTestId("times-count")).toHaveText("2 solves");
});

test("multiphase: taps record splits", async ({ page }) => {
  await createSession(page, "3BLD", "Multiphase", "3BLD", 2);
  await startSolve(page);
  await page.waitForTimeout(200);
  await pointer(page, "pointerdown");
  await pointer(page, "pointerup");
  await expectPhase(page, "running");
  await page.waitForTimeout(200);
  await pointer(page, "pointerdown");
  await pointer(page, "pointerup");
  await expectPhase(page, "result");
  await expect(page.getByTestId("phases")).toHaveText(/^P1 0\.\d{3} {2}P2 0\.\d{3}$/);

  await page.getByRole("link", { name: "Times" }).click();
  await page.getByLabel("Phase").selectOption({ label: "Phase 2" });
  await expect(page.getByRole("list", { name: "Solves" })).toContainText(/0\.\d{3}/);
});

test("manual entry and comp sim rounds", async ({ page }) => {
  await createSession(page, "Comp", "Comp sim");
  await setSessionToggle(page, "Manual time entry", true);
  const input = page.getByLabel("Enter time");
  await input.fill("12a");
  await page.getByRole("button", { name: "Save time" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Not a valid time" })).toBeVisible();
  for (const sTime of ["1000", "1100", "1200", "1300", "1400"]) {
    await input.fill(sTime);
    await page.getByRole("button", { name: "Save time" }).click();
  }
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 5");
  await expect(page.getByTestId("round-info")).toHaveText(/Round 1 . Ao5 12\.000/);
  await input.fill("DNF");
  await page.getByRole("button", { name: "Save time" }).click();
  await expect(page.getByTestId("round-info")).toHaveText(/Round 2 . 1\/5/);
  await expect(page.getByTestId("time")).toHaveText("DNF");

  await page.getByRole("link", { name: "Times" }).click();
  await page.getByRole("button", { name: "Rounds" }).click();
  await expect(page.getByRole("list", { name: "Rounds" })).toContainText("Ao5 12.00");
});

test("header pill: icon shows the session type, multiphase shows PHASES", async ({ page }) => {
  const pill = page.getByTestId("session-pill");
  await pill.getByRole("button", { name: "Show session type" }).click();
  await expect(pill).toContainText("Standard Session");
  await pill.getByRole("button", { name: "Show session type" }).click();
  await expect(pill).not.toContainText("Standard Session");
  await createSession(page, "Multi", "Multiphase", "3x3", 3);
  await expect(pill).toContainText("PHASES: 3");
});
