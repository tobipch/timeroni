import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { consoleProblems, openTimer } from "./helpers";

/* Battle royale (Tools). With E2E_DATABASE_URL several devices play against the real server. */

const bDb = Boolean(process.env.E2E_DATABASE_URL);
const S_NEEDS_DB = "needs E2E_DATABASE_URL (MariaDB) for the rooms";
const N_LONG = 30_000;

/** Screenshots for a look at the screens (PLAY_SHOTS=directory). */
const shot = async (page: Page, sName: string): Promise<void> => {
  if (process.env.PLAY_SHOTS) await page.screenshot({ path: `${process.env.PLAY_SHOTS}/${test.info().project.name}-${sName}.png` });
};

async function openRoyale(page: Page, sRoom = ""): Promise<void> {
  await openTimer(page);
  await page.goto(`/tools?tool=royale${sRoom ? `&room=${sRoom}` : ""}`);
  await expect(page.getByTestId("royale")).toBeVisible();
}

async function royaleDevice(browser: Browser, sName: string, sRoom = ""): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await openRoyale(page, sRoom);
  await page.getByLabel("Your name").fill(sName);
  if (sRoom) {
    await page.getByRole("button", { name: "Join", exact: true }).click();
    await expect(page.getByTestId("play-room")).toBeVisible();
  }
  return page;
}

/** Types a time into the timer of a race; it goes to the room without "Send" in between. */
async function type(page: Page, sTime: string): Promise<void> {
  await expect(page.getByTestId("play-scramble")).not.toHaveText(/Generating/, { timeout: N_LONG });
  const elField = page.getByRole("textbox", { name: "Enter time" });
  if (!(await elField.isVisible())) await page.getByRole("button", { name: "Enter time" }).click();
  await elField.fill(sTime);
  await page.getByRole("button", { name: "Send", exact: true }).first().click();
}

async function noViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations).toEqual([]);
}

test("without the server the royale's lobby opens and says that the rooms are not available", async ({ page }) => {
  test.skip(bDb, "runs without a database");
  await openRoyale(page);
  await page.getByRole("button", { name: "Real times" }).click();
  await page.getByRole("button", { name: "Open a room" }).click();
  // Without a name it asks for it.
  await expect(page.getByLabel("Your name")).toBeFocused();
  await page.getByLabel("Your name").fill("Tobi");
  await page.getByRole("button", { name: "Open a room" }).click();
  await expect(page.getByTestId("play-problem")).toHaveText(/not available/);
  await noViolations(page);
  expect(consoleProblems(page).filter((s) => !/503/.test(s))).toEqual([]);
});

test("Battle royale: three devices, the last one standing wins", async ({ browser }) => {
  test.skip(!bDb, S_NEEDS_DB);
  test.setTimeout(120_000);
  const a = await royaleDevice(browser, "Anna");
  await a.getByRole("button", { name: "1, out at once" }).click();
  await a.getByRole("button", { name: "Real times" }).click();
  await shot(a, "royale-lobby");
  await a.getByRole("button", { name: "Open a room" }).click();
  await expect(a.getByRole("button", { name: "3 people needed" })).toBeDisabled();
  const sCode = (await a.getByTestId("play-big-code").textContent()) ?? "";
  // Who opens the link is in the game at once.
  const b = await royaleDevice(browser, "Ben", sCode);
  const c = await royaleDevice(browser, "Cleo", sCode);
  await expect(c.getByRole("heading", { name: "Anna starts the game" })).toBeVisible();
  await shot(a, "royale-join");
  await a.getByRole("button", { name: "Start with 3" }).click();
  await type(a, "10.00");
  await type(b, "12.00");
  await type(c, "11.00");
  await expect(a.getByRole("heading", { name: "Ben is out" })).toBeVisible();
  await shot(a, "royale-result");
  await expect(b.getByRole("heading", { name: "You are out" })).toBeVisible({ timeout: N_LONG });
  await shot(b, "royale-out");
  await type(a, "10.00");
  await type(c, "9.00");
  for (const page of [a, b]) await expect(page.getByRole("heading", { name: "Cleo wins" })).toBeVisible();
  await expect(c.getByRole("heading", { name: "You win" })).toBeVisible();
  await expect(b.getByRole("button", { name: "Play again" })).toBeVisible({ timeout: N_LONG });
  await shot(a, "royale-end");
  await b.getByRole("button", { name: "Play again" }).click();
  await expect(b.getByRole("button", { name: "Start with 3" })).toBeEnabled();
  expect([a, b, c].flatMap(consoleProblems)).toEqual([]);
});
