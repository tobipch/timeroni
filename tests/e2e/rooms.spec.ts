import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { openTimer } from "./helpers";

/* The one-screen rooms with a faked server: they fit with 3, 8 and 12 players, and pass WCAG A/AA. */

// The service worker would pass the API calls on past page.route (WebKit).
test.use({ serviceWorkers: "block" });

const S_ME = "e2ePlayer00000000001";
const A_NAMES = ["Tobi", "Anna", "Luca", "Mia", "Christoph", "Ben", "Noemi", "Jan", "Alexandra", "Sam", "Leon", "Zoe"];
const A_TIMES = [9814, 10423, 11207, 12530, 8990, 13120, 14490, 10510, 11440, 15870, 12470, 9510];
const S_SCRAMBLE = "R2 U' F2 D L2 B2 U2 R' F D2 L' U B2 R2 F' D";

type Tool = "battle" | "prestige";

function roomState(tool: Tool, nPlayers: number, nRounds: number) {
  const members = A_NAMES.slice(0, nPlayers).map((name, i) => ({ pid: i === 0 ? S_ME : `p-${i}`, name, bActive: true, nSince: 1 }));
  const roster = members
    .map((m) => m.pid)
    .sort()
    .join(",");
  const rounds = Array.from({ length: nRounds }, (_, r) => {
    const entries = members.map((m, i) => ({ pid: m.pid, name: m.name, ms: A_TIMES[(i + r * 5) % 12] ?? 10000 }));
    return tool === "battle" ? { n: r + 1, event: "333", scramble: S_SCRAMBLE, mode: "battle", entries } : { n: r + 1, roster, entries };
  });
  const own = tool === "battle" ? { event: "333", mode: "battle", sScramble: S_SCRAMBLE, notice: null } : { story: { bOn: true, nStart: 2, nSeed: 42, level: "medium", aStarts: [2] } };
  return { code: "KXRT", nVersion: 9 + nRounds, nRound: nRounds + 1, members, aSubmitted: members.filter((_, i) => i % 2 === 1).map((m) => m.pid), nMyMs: null, rounds, ...own };
}

/** Opens the tool in a joined room; returns a switch to a later state. */
async function openRoom(page: Page, tool: Tool, nPlayers: number, patch: object = {}): Promise<(nRounds: number) => void> {
  let nRounds = 3;
  await page.route(`**/api/${tool}`, (route) => route.fulfill({ json: { bUnchanged: false, state: roomState(tool, nPlayers, nRounds) } }));
  await openTimer(page);
  const identity = { pid: S_ME, token: "e2eToken000000000000000000000000000001", name: "Tobi", room: "KXRT", ...(tool === "prestige" ? { lang: "en", bSound: false, bSecret: false } : {}), ...patch };
  await page.evaluate(([sKey, sValue]) => localStorage.setItem(sKey, sValue), [`timeroni.${tool}.v1`, JSON.stringify(identity)] as const);
  await page.goto(`/tools?tool=${tool}`);
  await expect(page.getByTestId(tool === "battle" ? "cb-room" : "mp-room")).toBeVisible();
  return (n) => (nRounds = n);
}

for (const tool of ["battle", "prestige"] as const) {
  for (const nPlayers of [3, 8, 12]) {
    test(`${tool}: ${nPlayers} players and a big timer fit on one phone screen`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 780 });
      await openRoom(page, tool, nPlayers);
      const sPrefix = tool === "battle" ? "cb" : "mp";
      await expect(page.getByTestId(`${sPrefix}-players`).getByRole("listitem")).toHaveCount(nPlayers);
      await expect(page.getByTestId(`${sPrefix}-scramble`)).not.toHaveText(/Generating/, { timeout: 20_000 });
      const size = await page.getByTestId(tool).evaluate((el) => ({ nOver: el.scrollHeight - el.clientHeight, nWide: el.scrollWidth - el.clientWidth }));
      expect(size).toEqual({ nOver: 0, nWide: 0 });
      const timer = await page.getByTestId(`${sPrefix}-timer`).boundingBox();
      expect(timer?.height).toBeGreaterThan(220);
    });
  }
}

for (const colorScheme of ["dark", "light"] as const) {
  test(`rooms and their sheets have no WCAG A/AA violations (${colorScheme})`, async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const aReport: string[] = [];
    const check = async (sWhere: string) => {
      const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      for (const v of result.violations) aReport.push(`${sWhere}: ${v.id} ${v.nodes.map((n) => n.target.join(" ")).slice(0, 4).join(" | ")}`);
    };
    const closeSheet = async () => {
      await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
    };

    // On a wide screen the big table replaces the "Standings" button: checked on its own, the rest narrower.
    if (testInfo.project.name.startsWith("desktop")) {
      await openRoom(page, "battle", 8);
      await expect(page.getByTestId("cb-compare")).toBeVisible();
      await check("battle wide");
      await page.unrouteAll();
      await page.setViewportSize({ width: 1000, height: 720 });
    }
    await openRoom(page, "battle", 8);
    await check("battle");
    for (const sButton of ["Event: 3x3", "Standings", "Room menu"]) {
      await page.getByRole("button", { name: sButton }).click();
      await check(`battle ${sButton}`);
      await closeSheet();
    }

    await page.unrouteAll();
    const showRounds = await openRoom(page, "prestige", 8, { bCount: true });
    await check("prestige");
    await page.getByTestId("mp-story").click();
    await check("prestige story");
    await page.getByRole("button", { name: "New story" }).click();
    await check("prestige new story");
    await closeSheet();
    for (const sButton of ["Event: 3x3", "History", "Menu"]) {
      await page.getByRole("button", { name: sButton }).click();
      await check(`prestige ${sButton}`);
      await closeSheet();
    }
    showRounds(4);
    await expect(page.getByTestId("mp-count")).toBeVisible({ timeout: 10_000 });
    await check("prestige count");
    // Typed on a keyboard as well: 13 + 14 + 11 + 11 + 16 + 12 + 10 + 10 is not 1.
    await page.keyboard.press("1");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("mp-count")).toContainText("1 is not it");
    await page.getByRole("button", { name: "Just show me" }).click();
    await expect(page.getByTestId("mp-sum")).toHaveText(/^\d+$/);
    // A legend or a Root / PB scene may follow; the sheet itself is under test.
    for (let i = 0; i < 6 && (await page.getByTestId("mp-legend").isVisible()); i++) await page.getByTestId("mp-legend").click();
    await expect(page.getByTestId("mp-fx")).toHaveCount(0, { timeout: 10_000 });
    await check("prestige result");
    expect(aReport).toEqual([]);
  });
}

test("rooms: a time over a minute stays on the phone screen while it runs", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await openRoom(page, "battle", 3);
  const press = (type: "pointerdown" | "pointerup") =>
    page.getByTestId("cb-surface").evaluate((el, sType) => el.dispatchEvent(new PointerEvent(sType, { pointerId: 1, pointerType: "touch", isPrimary: true, button: 0, bubbles: true, cancelable: true })), type);
  await press("pointerdown");
  await expect(page.getByTestId("cb-timer")).toHaveAttribute("data-phase", "ready");
  await press("pointerup");
  await page.evaluate(() => {
    const now = performance.now.bind(performance);
    performance.now = () => now() + 83_456;
  });
  await expect(page.getByTestId("cb-time")).toHaveText(/^1:2/);
  const box = await page.getByTestId("cb-time").boundingBox();
  expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
  expect((box?.x ?? 0) + (box?.width ?? 999)).toBeLessThanOrEqual(360);
});

/** Stores settings as the Settings screen would (the page is loaded again by openRoom's goto). */
async function withSettings(page: Page, patch: object): Promise<void> {
  await page.addInitScript((sPatch) => {
    const sKey = "timeroni.settings.v1";
    localStorage.setItem(sKey, JSON.stringify({ ...(JSON.parse(localStorage.getItem(sKey) ?? "{}") as object), ...(JSON.parse(sPatch) as object) }));
  }, JSON.stringify(patch));
}

test("battle: the scramble image follows the timer's setting", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await openRoom(page, "battle", 3);
  const image = page.getByTestId("cb-image").getByTestId("scramble-preview");
  await expect(image).toBeVisible();
  expect((await image.boundingBox())?.height).toBeGreaterThan(56);
  await withSettings(page, { bShowScrambleImage: false });
  await page.reload();
  await page.goto("/tools?tool=battle");
  await expect(page.getByTestId("cb-scramble")).toHaveText(S_SCRAMBLE);
  await expect(page.getByTestId("cb-image")).toHaveCount(0);
});

test("battle: digits go straight into the field, and who is done sees the wait instead of the old scramble", async ({ page, isMobile }) => {
  let nRound = 4;
  let nMyMs: number | null = null;
  await openRoom(page, "battle", 3);
  await page.unrouteAll();
  await page.route("**/api/battle", async (route) => {
    const request = route.request().postDataJSON() as { action: string; ms?: number };
    if (request.action === "submit") nMyMs = request.ms ?? null;
    const base = roomState("battle", 3, nRound - 1);
    await route.fulfill({ json: { bUnchanged: false, state: { ...base, nVersion: 100 + nRound * 2 + (nMyMs === null ? 0 : 1), aSubmitted: nMyMs === null ? ["p-1"] : ["p-1", S_ME], nMyMs } } });
  });
  await page.reload();
  await page.goto("/tools?tool=battle");
  await expect(page.getByTestId("cb-scramble")).toHaveText(S_SCRAMBLE);
  // No click before: the first digit opens the field and is in it.
  await page.keyboard.type("1234");
  const field = page.getByRole("textbox", { name: "Enter time" });
  await expect(field).toHaveValue("1234");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("cb-sent")).toHaveText("Waiting for Luca...");
  await expect(page.getByTestId("cb-scramble")).toHaveCount(0);
  await expect(page.getByTestId("cb-image")).toHaveCount(0);
  await expect(page.getByTestId("cb-time")).toHaveText("12.340");
  // Phone: the last rounds and the standings in the box; a wide screen has them in the big table.
  await expect(page.getByTestId("cb-waiting-compare")).toBeVisible({ visible: isMobile });
  if (isMobile) await expect(page.getByTestId("cb-waiting-rounds").locator("tbody tr")).toHaveCount(3);
  // The next round: the field is there again, focused on a computer; a phone keeps its keyboard closed.
  nMyMs = null;
  nRound = 5;
  await expect(page.getByTestId("cb-scramble")).toHaveText(S_SCRAMBLE, { timeout: 10_000 });
  await expect(field).toBeVisible();
  if (isMobile) await expect(field).not.toBeFocused();
  else await expect(field).toBeFocused();
});

test("battle: Timer Mode Typing opens the field at once", async ({ page }) => {
  await withSettings(page, { timerMode: "typing" });
  await openRoom(page, "battle", 3);
  await expect(page.getByRole("textbox", { name: "Enter time" })).toBeVisible();
});

test("battle: a wide screen shows everyone's times beside the room, a narrow one does not", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, "battle", 3);
  const table = page.getByTestId("cb-compare");
  await expect(table.getByRole("columnheader", { name: "Anna" })).toBeVisible();
  // Newest round first; Tobi's 9.814 (round 1) is his best and that round's winner.
  const rows = page.getByTestId("cb-compare-rounds").getByRole("row").filter({ hasText: /^\d/ });
  await expect(rows).toHaveCount(3);
  await expect(rows.last().locator("[data-winner]")).toHaveText("9.814");
  await expect(table.getByRole("row", { name: /^Best/ })).toContainText("9.814");
  await expect(page.getByRole("button", { name: "Standings" })).toBeHidden();
  const size = await page.getByTestId("battle").evaluate((el) => ({ nOver: el.scrollHeight - el.clientHeight, nWide: el.scrollWidth - el.clientWidth }));
  expect(size).toEqual({ nOver: 0, nWide: 0 });
  await page.setViewportSize({ width: 1000, height: 720 });
  await expect(table).toBeHidden();
  await page.getByRole("button", { name: "Standings" }).click();
  // Earlier rounds with everyone's time, not only the winner's.
  await expect(page.getByTestId("cb-history").locator("tbody tr").last()).toContainText("11.207");
});
