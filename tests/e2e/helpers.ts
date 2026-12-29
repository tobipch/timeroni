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

/** Dispatches a one-finger swipe on the timer surface (down, moves, up). */
export async function swipe(page: Page, direction: "left" | "right" | "up" | "down"): Promise<void> {
  await page.evaluate((sDirection) => {
    const el = document.querySelector("[data-testid=timer-surface]");
    if (!el) throw new Error("timer surface missing");
    const nDx = sDirection === "left" ? -1 : sDirection === "right" ? 1 : 0;
    const nDy = sDirection === "up" ? -1 : sDirection === "down" ? 1 : 0;
    const nX0 = 200;
    const nY0 = 400;
    const fire = (type: string, nStep: number) =>
      el.dispatchEvent(
        new PointerEvent(type, {
          pointerId: 7,
          pointerType: "touch",
          isPrimary: true,
          button: 0,
          bubbles: true,
          cancelable: true,
          clientX: nX0 + nDx * nStep,
          clientY: nY0 + nDy * nStep,
        }),
      );
    fire("pointerdown", 0);
    for (const nStep of [15, 35, 60, 90]) fire("pointermove", nStep);
    fire("pointerup", 90);
  }, direction);
}

/** Creates a session on the sessions page and returns to the timer. */
/** CubeTime's type names in "Add New Session"; tests may still say "Standard" / "Comp sim". */
const M_TYPE_BUTTON: Record<string, string> = {
  Standard: "Standard Session",
  Multiphase: "Multiphase",
  "Comp sim": "Compsim",
  Compsim: "Compsim",
  Playground: "Playground",
  "Timer Only": "Timer Only",
};

/**
 * Creates a session through "New Session" (type, name, event, phases; comp sim gets the target
 * 10.00 because CubeTime requires one) and returns to the timer.
 */
export async function createSession(page: Page, sName: string, sType: string, sEvent = "3x3", nPhases?: number) {
  await page.getByRole("link", { name: "Sessions" }).click();
  await page.getByRole("button", { name: "New Session" }).click();
  await page.getByRole("dialog", { name: "Add New Session" }).getByRole("button", { name: M_TYPE_BUTTON[sType] ?? sType, exact: true }).click();
  const form = page.getByRole("dialog", { name: /^New .* Session$/ });
  await form.getByLabel("Session Name").fill(sName);
  if (sType !== "Timer Only") await form.getByLabel("Session Event").selectOption({ label: sEvent });
  for (let n = 2; n < (nPhases ?? 2); n++) await form.getByRole("button", { name: "More phases" }).click();
  if (sType === "Comp sim" || sType === "Compsim") await form.getByLabel("Target").fill("10.00");
  await form.getByRole("button", { name: "Create" }).click();
  await expect(page.getByRole("button", { name: new RegExp(`^${sName},`) })).toHaveAttribute("aria-current", "true");
  await page.getByRole("link", { name: "Timer" }).click();
  await expect(page.getByTestId("session-picker")).toContainText(sName);
  // MultiBLD makes one scramble per cube in its entry form instead of the single scramble.
  if (sType !== "Timer Only" && sEvent !== "MultiBLD") await expect(page.getByTestId("scramble")).not.toHaveText(/Generating/, { timeout: 20_000 });
}

export async function expectPhase(page: Page, sPhase: string): Promise<void> {
  await expect(page.getByTestId("timer-root")).toHaveAttribute("data-phase", sPhase);
}

export async function openTimer(page: Page): Promise<void> {
  const aProblems: string[] = [];
  page.on("console", (msg) => {
    // "Failed to load resource" does not say which one.
    if (msg.type() === "error" || msg.type() === "warning") aProblems.push(msg.text().startsWith("Failed to load resource") ? `${msg.text()} ${msg.location().url}` : msg.text());
  });
  page.on("pageerror", (error) => aProblems.push(error.message));
  await page.goto("/");
  await expect(page.getByTestId("session-picker")).not.toHaveText("Loading...");
  await expect(page.getByTestId("scramble")).not.toHaveText(/Generating/, { timeout: 20_000 });
  await expectPhase(page, "idle");
  (page as Page & { aProblems?: string[] }).aProblems = aProblems;
}

/** Opens the Settings tab and one of its groups (the cards on the top level). */
export async function openSettings(page: Page, sGroup: "WCA Sync" | "General" | "Appearance" | "Bluetooth" | "Stackmat" | "About"): Promise<void> {
  await page.getByRole("link", { name: "Settings" }).click();
  const groups = page.getByTestId("settings-groups");
  // The account row is named after the WCA user once signed in.
  await (sGroup === "WCA Sync" ? groups.getByTestId("account-row") : groups.getByRole("button", { name: sGroup, exact: true })).click();
  await expect(page.getByRole("heading", { level: 1, name: sGroup === "WCA Sync" ? "Account" : sGroup, exact: true })).toBeVisible();
}

/** Changes a global setting (checkbox or select option label) in Settings and returns to the timer. */
export async function setSetting(page: Page, sLabel: string, value: boolean | string, sGroup: "General" | "Appearance" = "General"): Promise<void> {
  await openSettings(page, sGroup);
  const el = page.getByLabel(sLabel, { exact: true });
  if (typeof value === "boolean") await el.setChecked(value);
  else await el.selectOption({ label: value });
  await page.getByRole("link", { name: "Timer" }).click();
  await expect(page.getByTestId("scramble")).not.toHaveText(/Generating/, { timeout: 20_000 });
}

/**
 * WebKit reports requests that a reload or navigation aborts (Next.js prefetches of other pages, a
 * module import or the scramble worker in flight) as errors; they are not app problems.
 */
const A_NAVIGATION_NOISE = [
  /\?_rsc=\S+ due to access control checks\.$/, /\/vendor\/cubing\/\S+\.js due to access control checks\.$/, /^Unhandled Promise Rejection: TypeError: Importing a module script is canceled\.$/,
  // Newer WebKit words an aborted import of the vendor bundle like this.
  /^Unhandled Promise Rejection: TypeError: Cross-origin script load denied by Cross-Origin Resource Sharing policy\.$/,
  // Also as the app's own error log prints it ("[app] ...") and with the error's name.
  /^(\[app\] |TypeError: )?Importing a module script failed\.$/,
  // A reload while cubing.js starts its worker: the aborted import makes it try its fallback, a file our bundle does not have.
  /^Failed to load resource: .* 404 .*\/vendor\/cubing\/search-worker-entry\.js$/,
];

export function consoleProblems(page: Page): string[] {
  return ((page as Page & { aProblems?: string[] }).aProblems ?? []).filter((s) => !A_NAVIGATION_NOISE.some((re) => re.test(s)));
}

/** Holds until the timer is ready (session hold time) and starts it. */
export async function startSolve(page: Page): Promise<number> {
  await pointer(page, "pointerdown");
  await expectPhase(page, "ready");
  const nStart = await pointer(page, "pointerup");
  await expectPhase(page, "running");
  return nStart;
}

/** Expected display of a raw duration under one minute: truncated to whole ms, 3 d.p. */
export function format(nMs: number): string {
  const nWhole = Math.floor(nMs);
  return `${Math.floor(nWhole / 1000)}.${String(nWhole % 1000).padStart(3, "0")}`;
}

/**
 * The iOS install hint (WebKit on phones only) floats above the bottom cards and takes their taps;
 * specs that tap the cards dismiss it first.
 */
export async function dismissInstallHint(page: Page, bIosPhone: boolean): Promise<void> {
  if (!bIosPhone) return;
  const hint = page.getByTestId("install-hint");
  await hint.getByRole("button", { name: "Dismiss" }).click();
  await expect(hint).toHaveCount(0);
}

/**
 * Writes solves with the given times into the first session (straight into IndexedDB) and reloads.
 * They are a minute apart in the past, or at aCreatedAt.
 */
export async function seedSolves(page: Page, aTimesMs: number[], nTotal = aTimesMs.length, aCreatedAt?: number[]) {
  // Later batches get later dates, so they are the newest solves.
  const nFirst = nTotal - aTimesMs.length;
  await page.evaluate(async ([aTimes, nFirstIndex, aWhen]) => {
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
    const nStart = 1_700_000_000_000 + nFirstIndex * 60_000;
    aTimes.forEach((nTimeMs, i) =>
      tx.objectStore("solves").put({
        id: crypto.randomUUID(),
        sessionId: sessions[0]?.id ?? "",
        timeMs: nTimeMs,
        penalty: "none",
        scramble: "R U R' U'",
        event: "333",
        createdAt: aWhen?.[i] ?? nStart + i * 60_000,
        updatedAt: aWhen?.[i] ?? nStart + i * 60_000,
        deleted: false,
      }),
    );
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, [aTimesMs, nFirst, aCreatedAt] as const);
  await page.reload();
  await expect(page.getByTestId("solve-count")).toHaveText(`Solves: ${nTotal}`);
}

/** Sends a typed time in a room of Cube Battle or Manchester Prestige ("Enter time" stays open between rounds). */
export async function sendRoomTime(page: Page, sTime: string): Promise<void> {
  const field = page.getByRole("textbox", { name: "Enter time" });
  if (!(await field.isVisible())) await page.getByRole("button", { name: "Enter time" }).click();
  await field.fill(sTime);
  await page.getByRole("button", { name: "Send" }).click();
}
