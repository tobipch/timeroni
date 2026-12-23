import { expect, test } from "@playwright/test";
import { expectPhase, openTimer, pointer } from "./helpers";

/*
 * Load test: 20'000 solves in one session. Checks that the list scrolls
 * smoothly and that the timer start/stop handlers stay far below one frame.
 * Runs on desktop Chromium only (timing in emulated mobile adds nothing).
 */
test.skip(({ browserName, isMobile }) => browserName !== "chromium" || isMobile, "load test runs on desktop Chromium");
test.setTimeout(120_000);

const N_SOLVES = 20_000;

test("20'000 solves: smooth list, instant timer", async ({ page }) => {
  await openTimer(page);
  await page.evaluate(async (nCount) => {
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
    const sSessionId = sessions[0]?.id ?? "";
    const tx = db.transaction("solves", "readwrite");
    const store = tx.objectStore("solves");
    const nStart = Date.now() - nCount * 60_000;
    for (let i = 0; i < nCount; i++) {
      store.put({
        id: crypto.randomUUID(),
        sessionId: sSessionId,
        timeMs: 8000 + ((i * 7919) % 9000),
        penalty: i % 50 === 0 ? "plus2" : i % 97 === 0 ? "dnf" : "none",
        scramble: "R U R' U' R' F R2 U' R' U' R U R' F'",
        event: "333",
        ...(i % 10 === 0 ? { comment: `comment ${i}` } : {}),
        createdAt: nStart + i * 60_000,
        updatedAt: nStart + i * 60_000,
        deleted: false,
      });
    }
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, N_SOLVES);

  const nLoadStart = Date.now();
  await page.reload();
  await expect(page.getByTestId("solve-count")).toHaveText(`Solves: ${N_SOLVES}`, { timeout: 30_000 });
  const nLoadMs = Date.now() - nLoadStart;
  // As in CubeTime, the timer starts only once the scramble is there.
  await expect(page.getByTestId("scramble")).not.toHaveText(/Generating/, { timeout: 20_000 });

  // Timer handlers: synchronous processing time of start and stop.
  const measure = (type: "pointerdown" | "pointerup") =>
    page.evaluate((sType) => {
      const el = document.querySelector("[data-testid=timer-surface]");
      const t0 = performance.now();
      el?.dispatchEvent(new PointerEvent(sType, { pointerId: 1, pointerType: "touch", bubbles: true, cancelable: true }));
      return performance.now() - t0;
    }, type);
  await measure("pointerdown");
  await expectPhase(page, "ready");
  const nStartMs = await measure("pointerup");
  await expectPhase(page, "running");
  const nStopMs = await measure("pointerdown");
  await pointer(page, "pointerup");
  await expect(page.getByTestId("solve-count")).toHaveText(`Solves: ${N_SOLVES + 1}`);

  // List: scroll through and record frame durations.
  await page.getByRole("link", { name: "Times" }).click();
  await expect(page.getByTestId("times-count")).toHaveText(`${N_SOLVES + 1} solves`);
  const aFrames = await page.evaluate(async () => {
    const el = document.querySelector("[data-testid=virtual-list]");
    if (!el) throw new Error("list missing");
    const aDurations: number[] = [];
    let nPrev = performance.now();
    for (let i = 0; i < 120; i++) {
      el.scrollTop += 900;
      await new Promise(requestAnimationFrame);
      const nNow = performance.now();
      aDurations.push(nNow - nPrev);
      nPrev = nNow;
    }
    return aDurations;
  });
  const aSorted = [...aFrames].sort((a, b) => a - b);
  const nP95 = aSorted[Math.floor(aSorted.length * 0.95)] ?? 0;
  const nRows = await page.getByRole("list", { name: "Solves" }).getByRole("listitem").count();

  // Statistics page with 20'000 solves: all rolling averages up to ao1000, trend and distribution.
  const nStatsStart = Date.now();
  await page.getByRole("link", { name: "Stats" }).click();
  await expect(page.getByTestId("best-ao100")).not.toHaveText("-");
  await expect(page.getByTestId("time-trend").getByTestId("trend-line")).toBeVisible();
  const nStatsMs = Date.now() - nStatsStart;
  await page.getByTestId("time-trend").getByRole("button", { name: "Spread" }).click();
  await expect(page.getByTestId("time-distribution-chart")).toBeVisible();

  // Big trend: opening it, then the longest frame of the zoom to the last 100 solves.
  await page.getByTestId("time-trend").getByRole("button", { name: "Trend", exact: true }).click();
  const nTrendStart = Date.now();
  await page.getByTestId("trend-chart").click();
  await expect(page.getByTestId("trend-singles")).toBeVisible();
  const nTrendMs = Date.now() - nTrendStart;
  const nZoomMs = await page.evaluate(async () => {
    const el = [...document.querySelectorAll<HTMLElement>("[aria-label=Period] button")].find((e) => e.textContent === "100 solves");
    el?.click();
    let nLongest = 0;
    let nPrev = performance.now();
    for (let i = 0; i < 40; i++) {
      await new Promise(requestAnimationFrame);
      const nNow = performance.now();
      nLongest = Math.max(nLongest, nNow - nPrev);
      nPrev = nNow;
    }
    return nLongest;
  });
  await expect(page.getByTestId("trend-head")).toContainText("100 solves");

  console.log(
    `load ${nLoadMs} ms, start handler ${nStartMs.toFixed(2)} ms, stop handler ${nStopMs.toFixed(2)} ms, ` +
      `scroll p95 frame ${nP95.toFixed(1)} ms, rendered cells ${nRows}, stats page ${nStatsMs} ms, big trend ${nTrendMs} ms, longest zoom frame ${nZoomMs.toFixed(1)} ms`,
  );
  expect(nStartMs).toBeLessThan(16);
  expect(nStopMs).toBeLessThan(16);
  expect(nP95).toBeLessThan(50);
  expect(nRows).toBeGreaterThan(0);
  // Grid of 3 per row: only the visible rows (plus overscan) are rendered, never the 20'000 cells.
  expect(nRows).toBeLessThan(3 * 60);
  expect(nStatsMs).toBeLessThan(3000);
});
