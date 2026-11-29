import { expect, type Page } from "@playwright/test";

/**
 * Pointer events are dispatched synthetically: Playwright cannot hold a touch
 * on WebKit. event.timeStamp of a synthetic event is its creation time on the
 * performance.now() base, so the returned timestamps match what the app uses.
 */
export async function pointer(page: Page, type: "pointerdown" | "pointerup" | "pointercancel", nId = 1): Promise<number> {
  return page.evaluate(
    ({ type, nId }) => {
      const el = document.querySelector("[data-testid=timer-surface]");
      if (!el) throw new Error("timer surface missing");
      const event = new PointerEvent(type, {
        pointerId: nId,
        pointerType: "touch",
        isPrimary: nId === 1,
        button: 0,
        bubbles: true,
        cancelable: true,
      });
      el.dispatchEvent(event);
      return event.timeStamp;
    },
    { type, nId },
  );
}

export async function expectPhase(page: Page, sPhase: string): Promise<void> {
  await expect(page.getByTestId("timer-root")).toHaveAttribute("data-phase", sPhase);
}

export async function openTimer(page: Page): Promise<void> {
  const aProblems: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" || msg.type() === "warning") aProblems.push(msg.text());
  });
  page.on("pageerror", (error) => aProblems.push(error.message));
  await page.goto("/");
  await expect(page.getByTestId("session-picker")).not.toHaveText("Loading...");
  await expect(page.getByTestId("scramble")).not.toHaveText(/Generating/, { timeout: 20_000 });
  await expectPhase(page, "idle");
  (page as Page & { aProblems?: string[] }).aProblems = aProblems;
}

/** Changes a setting of the active session on the settings page and returns to the timer. */
export async function setSessionToggle(page: Page, sLabel: string, bValue: boolean): Promise<void> {
  await page.getByRole("link", { name: "Settings" }).click();
  const elToggle = page.getByLabel(sLabel);
  // The checkbox reflects the stored value, so it flips only after the DB commit.
  if ((await elToggle.isChecked()) !== bValue) await elToggle.click();
  if (bValue) await expect(elToggle).toBeChecked();
  else await expect(elToggle).not.toBeChecked();
  await page.getByRole("link", { name: "Timer" }).click();
  await expect(page.getByTestId("scramble")).not.toHaveText(/Generating/, { timeout: 20_000 });
}

export function consoleProblems(page: Page): string[] {
  return (page as Page & { aProblems?: string[] }).aProblems ?? [];
}

/** Holds long enough for the default 300 ms hold time and starts the timer. */
export async function startSolve(page: Page): Promise<number> {
  await pointer(page, "pointerdown");
  await expectPhase(page, "ready");
  const nStart = await pointer(page, "pointerup");
  await expectPhase(page, "running");
  return nStart;
}

/** Truncation as the app does it (below 10 minutes). */
export function truncate10(nMs: number): number {
  return Math.floor(Math.floor(nMs) / 10) * 10;
}

export function format(nMs: number): string {
  const nSeconds = Math.floor(nMs / 1000);
  const nCentis = Math.floor((nMs % 1000) / 10);
  return `${nSeconds}.${String(nCentis).padStart(2, "0")}`;
}
