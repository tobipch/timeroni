import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { consoleProblems, expectPhase, openSettings, openTimer, pointer } from "./helpers";

test.use({ storageState: { cookies: [], origins: [] } });

/** December with many events; the Christmas popup counts as shown. */
async function openWithDecember(page: Page, sNow: string) {
  await page.clock.setFixedTime(new Date("2026-12-26T12:00:00"));
  await page.addInitScript(() => localStorage.setItem("timeroni.christmas", "9999"));
  await openTimer(page);
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("timeroni");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const sessions = await new Promise<{ id: string }[]>((resolve, reject) => {
      const request = db.transaction("sessions").objectStore("sessions").getAll();
      request.onsuccess = () => resolve(request.result as { id: string }[]);
      request.onerror = () => reject(request.error);
    });
    const tx = db.transaction("solves", "readwrite");
    const events: [string, number, number][] = [["333", 12_000, 130], ["222", 4000, 40], ["minx", 80_000, 60], ["777", 260_000, 20], ["444", 50_000, 30], ["555", 95_000, 25], ["666", 170_000, 12], ["pyram", 6000, 30], ["skewb", 7000, 30], ["sq1", 21_000, 100], ["clock", 9000, 30], ["333oh", 21_000, 30], ["333bf", 95_000, 14], ["fto", 65_000, 20], ["333fm", 31_000, 3]];
    for (const [event, nMs, nCount] of events) {
      for (let i = 0; i < nCount; i++) {
        const at = new Date(2026, 11, 2 + ((i * 7 + nMs) % 29), 17 + (i % 5), i % 60).getTime();
        const timeMs = event === "333fm" ? nMs + i * 1000 : Math.round(nMs * (1.15 - (0.25 * (at - Date.UTC(2026, 11, 1))) / 2_600_000_000 + (i % 7) / 60));
        tx.objectStore("solves").put({ id: crypto.randomUUID(), sessionId: sessions[0]?.id, timeMs, penalty: event === "333bf" && i % 3 === 0 ? "dnf" : "none", scramble: "R U R' U'", event, createdAt: at, updatedAt: at, deleted: false });
      }
    }
    const at = new Date(2026, 11, 20, 20).getTime();
    tx.objectStore("solves").put({ id: crypto.randomUUID(), sessionId: sessions[0]?.id, timeMs: 1_500_000, penalty: "none", scramble: "R U", event: "333mbf", multi: { solved: 5, attempted: 6 }, createdAt: at, updatedAt: at, deleted: false });
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  });
  await page.clock.setFixedTime(new Date(sNow));
  await page.reload();
  await expectPhase(page, "idle");
}

test("recap: nothing before 31 December", async ({ page }) => {
  await openWithDecember(page, "2026-12-30T23:00:00");
  await page.waitForTimeout(2500);
  await expect(page.getByTestId("recap-invite")).toHaveCount(0);
  await openSettings(page, "WCA Sync");
  await expect(page.getByTestId("account-medals")).toBeVisible();
  await expect(page.getByTestId("recap-card")).toHaveCount(0);
  await page.goto("/settings#updates");
  await expect(page.getByTestId("update-day").first()).toBeVisible();
  await expect(page.getByText("Your early days")).toHaveCount(0);
});

test("recap: invitation on 31 December, once; the story and its cards", async ({ page }) => {
  await openWithDecember(page, "2026-12-31T10:00:00");
  const invite = page.getByTestId("recap-invite");
  await expect(invite).toBeVisible();
  await invite.getByRole("button", { name: "Open the story" }).click();
  const story = page.getByTestId("recap-story");
  await expect(story.getByTestId("recap-cover")).toContainText("575 solves in 16 events since 2");
  await expect(invite).toHaveCount(0);

  const aCards = story.locator("section");
  const nCards = await aCards.count();
  expect(nCards).toBeGreaterThanOrEqual(9);
  for (let i = 0; i < nCards; i++) {
    const card = aCards.nth(i);
    await expect(card).not.toHaveAttribute("inert");
    // No card is cut off at the bottom or the side.
    const nOver = await card.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const aBoxes = [...el.querySelectorAll("h2, p, b, span, button, .num")].map((e) => e.getBoundingClientRect());
      return Math.max(0, ...aBoxes.flatMap((r) => (r.width ? [r.bottom - box.bottom, r.right - box.right, box.left - r.left] : [])));
    });
    expect(nOver, `card ${i + 1}`).toBeLessThanOrEqual(1);
    if (i < nCards - 1) await page.keyboard.press("ArrowRight");
  }
  await expect(story.getByTestId("recap-ticket")).toContainText("All-rounder");
  const result = await new AxeBuilder({ page }).include("[data-testid=recap-story]").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);

  await aCards.last().getByRole("button", { name: "Close" }).click();
  await expect(story).toHaveCount(0);
  // The timer works, and the invitation does not come back.
  await pointer(page, "pointerdown");
  await expectPhase(page, "ready");
  await pointer(page, "pointerup");
  await expectPhase(page, "running");
  await page.reload();
  await expectPhase(page, "idle");
  await page.waitForTimeout(2500);
  await expect(invite).toHaveCount(0);

  // It stays on the account page.
  await openSettings(page, "WCA Sync");
  await page.getByTestId("recap-card").click();
  await expect(story.getByTestId("recap-cover")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(story).toHaveCount(0);
  expect(consoleProblems(page)).toEqual([]);
});

test("recap: the ticket as a picture", async ({ page, isMobile }) => {
  test.skip(isMobile, "phones open the share sheet");
  await openWithDecember(page, "2027-02-01T10:00:00");
  await openSettings(page, "WCA Sync");
  await page.getByTestId("recap-card").click();
  const story = page.getByTestId("recap-story");
  const next = story.getByRole("button", { name: "Next card" });
  await expect(next).toBeEnabled();
  while (await next.isEnabled()) {
    await next.click();
    await page.waitForTimeout(700);
  }
  const download = page.waitForEvent("download");
  await story.getByRole("button", { name: "Share as a picture" }).click();
  expect((await download).suggestedFilename()).toBe("timeroni-early-days-2026.png");
});
