import { expect, test, type Page } from "@playwright/test";
import { consoleProblems, expectPhase, openSettings, openTimer, setSetting } from "./helpers";

/**
 * A fake audio input that plays the signal of a Stackmat (1200 baud, 8N1). window.__stackmat(status, ms) sets what the
 * timer sends about ten times a second; "run" lets its time go up, null switches it off.
 */
async function fakeStackmat(page: Page) {
  await page.addInitScript(() => {
    let state: { sStatus: string; nTimeMs: number; nSince: number } | null = null;
    const packet = (sStatus: string, nTimeMs: number) => {
      const sDigits = `${Math.floor(nTimeMs / 60_000)}${String(nTimeMs % 60_000).padStart(5, "0")}`;
      const nSum = [...sDigits].reduce((n, s) => n + Number(s), 64);
      return [...`${sStatus}${sDigits}`].map((s) => s.charCodeAt(0)).concat(nSum, 10, 13);
    };
    const open = () => {
      const context = new AudioContext();
      const out = context.createMediaStreamDestination();
      const nPerBit = context.sampleRate / 1200;
      // The line rests at the level of a 1; the packets pull it down.
      const rest = context.createConstantSource();
      rest.offset.value = 0.4;
      rest.connect(out);
      rest.start();
      window.setInterval(() => {
        if (!state) return;
        const nTimeMs = state.sStatus === " " ? Math.round(performance.now() - state.nSince) : state.nTimeMs;
        const aBits = packet(state.sStatus, nTimeMs).flatMap((nByte) => [0, ...Array.from({ length: 8 }, (_, n) => (nByte >> n) & 1), 1]);
        aBits.push(1, 1, 1);
        const buffer = context.createBuffer(1, Math.floor(aBits.length * nPerBit), context.sampleRate);
        buffer.copyToChannel(Float32Array.from({ length: buffer.length }, (_, n) => (aBits[Math.floor(n / nPerBit)] ? 0 : -0.8)), 0);
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.connect(out);
        source.start();
      }, 120);
      return out.stream;
    };
    const win = window as unknown as { __stackmat: (s: string | null, n?: number) => void; __constraints: unknown[] };
    win.__constraints = [];
    win.__stackmat = (sStatus, nTimeMs = 0) => {
      state = sStatus === null ? null : { sStatus, nTimeMs, nSince: performance.now() };
    };
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      win.__constraints.push(constraints);
      return open();
    };
    navigator.mediaDevices.enumerateDevices = async () =>
      ["Built-in Microphone", "USB Audio Adapter"].map((label, n) => ({ kind: "audioinput", deviceId: `in-${n}`, groupId: "g", label, toJSON: () => ({}) }) as MediaDeviceInfo);
  });
}

const stackmat = (page: Page, sStatus: string | null, nTimeMs = 0) =>
  page.evaluate(([s, n]) => (window as unknown as { __stackmat: (s: string | null, n: number) => void }).__stackmat(s, n), [sStatus, nTimeMs] as const);

test.afterEach(async ({ page }) => {
  expect(consoleProblems(page)).toEqual([]);
});

test("a Stackmat on the audio input connects in Settings and its time is saved", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "the fake audio input needs Chromium");
  await fakeStackmat(page);
  await openTimer(page);
  await expect(page.getByTestId("stackmat-button")).toHaveCount(0);
  await openSettings(page, "Stackmat");
  await expect(page.getByTestId("stackmat-status")).toHaveText("Not connected");
  await page.getByTestId("stackmat-section").getByRole("button", { name: "Connect" }).click();
  await expect(page.getByTestId("stackmat-status")).toHaveText("No signal from the timer");
  await expect(page.getByTestId("stackmat-info")).toContainText("The audio input is silent");
  // Another input: the cable is in the USB adapter.
  await page.getByLabel("Audio Input").selectOption("USB Audio Adapter");
  await stackmat(page, "I");
  await expect(page.getByTestId("stackmat-status")).toHaveText("Stackmat connected");
  const aConstraints = await page.evaluate(() => (window as unknown as { __constraints: { audio: Record<string, unknown> }[] }).__constraints);
  expect(aConstraints.at(-1)?.audio).toEqual({ echoCancellation: false, noiseSuppression: false, autoGainControl: false, deviceId: { exact: "in-1" } });

  await page.getByRole("link", { name: "Timer" }).click();
  await expect(page.getByTestId("scramble")).not.toHaveText(/Generating/, { timeout: 20_000 });
  await expect(page.getByRole("button", { name: "Stackmat connected" })).toBeVisible();
  await stackmat(page, "C");
  await expectPhase(page, "holding");
  await stackmat(page, "A");
  await expectPhase(page, "ready");
  await stackmat(page, " ");
  await expectPhase(page, "running");
  await stackmat(page, "S", 12_345);
  await expectPhase(page, "result");
  await expect(page.getByTestId("time")).toHaveText("12.345");
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 1");
  // The reset is no new solve.
  await stackmat(page, "I");
  await stackmat(page, "C");
  await expectPhase(page, "holding");

  // Back at 0 without a stop: the attempt ends, nothing is saved and the timer does not run on (phantom starts).
  await stackmat(page, "A");
  await stackmat(page, " ");
  await expectPhase(page, "running");
  await stackmat(page, "I");
  await expectPhase(page, "idle");
  await expect(page.getByTestId("time")).toHaveText("12.345");
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 1");
  await expect(page.getByTestId("scramble")).toBeVisible();

  // The signal drops out during a solve and comes back: the timer's stop still counts.
  await stackmat(page, "A");
  await stackmat(page, " ");
  await expectPhase(page, "running");
  await stackmat(page, null);
  await page.waitForTimeout(1500);
  await expectPhase(page, "running");
  await stackmat(page, "S", 9876);
  await expectPhase(page, "result");
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 2");
  await expect(page.getByTestId("time")).toHaveText("9.876");
  await stackmat(page, "I");
  await stackmat(page, "C");
  await expectPhase(page, "holding");

  // Switched off: the hold ends, the input keeps listening and hears the timer again.
  await stackmat(page, null);
  await expect(page.getByRole("button", { name: "Stackmat: no signal yet" })).toBeVisible();
  await expectPhase(page, "idle");
  await stackmat(page, "I");
  await expect(page.getByRole("button", { name: "Stackmat connected" })).toBeVisible();

  await openSettings(page, "Stackmat");
  await page.getByTestId("stackmat-section").getByRole("button", { name: "Disconnect" }).click();
  await expect(page.getByTestId("stackmat-status")).toHaveText("Not connected");
  await page.getByRole("link", { name: "Timer" }).click();
  await expect(page.getByTestId("stackmat-button")).toHaveCount(0);
});

test("a blocked microphone says what to do", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "the fake audio input needs Chromium");
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => Promise.reject(new DOMException("Permission denied", "NotAllowedError"));
  });
  await openTimer(page);
  await openSettings(page, "Stackmat");
  await page.getByTestId("stackmat-section").getByRole("button", { name: "Connect" }).click();
  await expect(page.getByTestId("stackmat-info")).toContainText("The browser blocks the microphone.");
  await expect(page.getByTestId("stackmat-status")).toHaveText("Not connected");
});

test("the page may use the microphone (header)", async ({ request }) => {
  expect((await request.get("/")).headers()["permissions-policy"]).toContain("microphone=(self)");
  expect((await request.get("/worklets/stackmat.js")).headers()["content-type"]).toContain("javascript");
});

test("the typing button is off by default and switches between timer and typing", async ({ page, isMobile }) => {
  await openTimer(page);
  await expect(page.getByRole("button", { name: "Type times" })).toHaveCount(0);
  await setSetting(page, "Show typing button", true);
  const button = page.getByRole("button", { name: "Type times" });
  await expect(button).toHaveAttribute("aria-pressed", "false");
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "true");
  const field = page.getByLabel("Enter time");
  // A phone has the app's own keys, no keyboard to open.
  if (isMobile) await expect(page.getByTestId("typing-pad")).toBeVisible();
  else await expect(field).toBeFocused();
  await field.fill("1234");
  await field.press("Enter");
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 1");
  await button.click();
  await expect(field).toHaveCount(0);
  await expect(page.getByTestId("time")).toHaveText("12.340");
});
