import { expect, test, type Page } from "@playwright/test";
import { consoleProblems, expectPhase, openSettings, openTimer } from "./helpers";

/** A fake Web Bluetooth with one GAN timer; window.__gan(state, payload) sends a state packet. */
async function fakeBluetooth(page: Page) {
  await page.addInitScript(() => {
    const crc = (a: number[]) => {
      let n = 0xffff;
      for (const b of a) {
        n ^= b << 8;
        for (let i = 0; i < 8; i++) n = n & 0x8000 ? (n << 1) ^ 0x1021 : n << 1;
      }
      return n & 0xffff;
    };
    const characteristic = Object.assign(new EventTarget(), {
      value: undefined as DataView | undefined,
      startNotifications: async () => characteristic,
    });
    const server = {
      connected: false,
      connect: async () => {
        server.connected = true;
        return server;
      },
      disconnect: () => {
        server.connected = false;
        device.dispatchEvent(new Event("gattserverdisconnected"));
      },
      getPrimaryService: async () => ({ getCharacteristic: async () => characteristic }),
    };
    const device = Object.assign(new EventTarget(), { id: "gan-1", name: "GAN-1a2b", gatt: server });
    Object.defineProperty(navigator, "bluetooth", {
      value: { getAvailability: async () => true, requestDevice: async () => device, getDevices: async () => [] },
    });
    (window as unknown as { __gan: (n: number, a?: number[]) => void }).__gan = (nState, aPayload = []) => {
      const aBody = [0x01, nState, ...aPayload];
      const nCrc = crc(aBody);
      characteristic.value = new DataView(new Uint8Array([0xfe, aBody.length + 4, ...aBody, nCrc & 0xff, nCrc >> 8]).buffer);
      characteristic.dispatchEvent(new Event("characteristicvaluechanged"));
    };
    (window as unknown as { __ganDrop: () => void }).__ganDrop = () => server.disconnect();
  });
}

const gan = (page: Page, nState: number, aPayload: number[] = []) =>
  page.evaluate(([n, a]) => (window as unknown as { __gan: (n: number, a: number[]) => void }).__gan(n, a), [nState, aPayload] as const);

test.afterEach(async ({ page }) => {
  expect(consoleProblems(page)).toEqual([]);
});

test("without Web Bluetooth the Bluetooth page is greyed out and says what to do", async ({ page }) => {
  await openTimer(page);
  await expect(page.getByTestId("bt-timer-button")).toHaveCount(0);
  await openSettings(page, "Bluetooth");
  await expect(page.getByTestId("bt-section").getByRole("button", { name: "Connect" })).toBeDisabled();
  await expect(page.getByTestId("bt-status")).toHaveText("Unavailable");
  await expect(page.getByTestId("bt-help")).toBeVisible();
  await expect(page.getByTestId("bt-help")).toContainText(/Bluefy|Chrome|Bluetooth is off/);
  await expect(page.getByTestId("bluefy-lab")).toHaveCount(0);
});

test("on iPhone the help points to Bluefy", async ({ browser }) => {
  const context = await browser.newContext({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" });
  await context.addInitScript(() => Object.defineProperty(navigator, "bluetooth", { value: undefined }));
  const page = await context.newPage();
  await page.goto("/settings#bluetooth");
  const help = page.getByTestId("bt-help");
  await expect(help).toContainText("Not available in Safari on iPhone and iPad");
  await expect(help.getByRole("link", { name: "Bluefy - Web BLE Browser" })).toHaveAttribute("href", "https://apps.apple.com/app/id1492822055");
  await expect(page.getByTestId("bt-section").getByRole("button", { name: "Connect" })).toBeDisabled();
  // The temporary Bluefy full screen test: links that open this page in Bluefy, numbered.
  const lab = page.getByTestId("bluefy-lab");
  const sOrigin = new URL(page.url()).origin;
  await expect(lab.getByRole("link", { name: "1. open?url= (encoded)" })).toHaveAttribute("href", `bluefy://open?url=${encodeURIComponent(`${sOrigin}/settings?bf=1#bluetooth`)}`);
  await expect(lab.getByRole("link", { name: "11. bluefy://host/path" })).toHaveAttribute("href", `${sOrigin.replace(/^https?:/, "bluefy:")}/settings?bf=11#bluetooth`);
  await lab.getByRole("button", { name: "Check" }).click();
  await expect(lab.getByTestId("bluefy-lab-result")).toContainText("Test link: none (opened directly)");
  await expect(lab.getByTestId("bluefy-lab-result")).toContainText("Web Bluetooth: no");
  await context.close();
});

test("the Bluefy test says which link opened the page and reports a failed full screen", async ({ browser }) => {
  const context = await browser.newContext({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148" });
  await context.addInitScript(() => {
    Object.defineProperty(navigator, "bluetooth", { value: { getAvailability: async () => true, requestDevice: async () => Promise.reject(new Error("none")) } });
    Object.defineProperty(Element.prototype, "requestFullscreen", { value: () => Promise.reject(new TypeError("Not supported")) });
  });
  const page = await context.newPage();
  await page.goto("/settings?bf=3#bluetooth");
  const lab = page.getByTestId("bluefy-lab");
  await lab.getByRole("button", { name: "Try full screen" }).click();
  const result = lab.getByTestId("bluefy-lab-result");
  await expect(result).toContainText("requestFullscreen() failed: TypeError: Not supported");
  await expect(result).toContainText("Test link: 3");
  await expect(result).toContainText("Web Bluetooth: yes");
  await expect(result).toContainText("navigator.bluetooth keys: getAvailability, requestDevice");
  await expect(result).toContainText("--- requestDevice:");
  await context.close();
});

test("the Bluefy test captures Bluefy's command messages and sends other intent numbers", async ({ browser }) => {
  const context = await browser.newContext({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Version/3.9.3 Bluefy/3.9.3" });
  await context.addInitScript(() => {
    const aSeen: unknown[] = [];
    const ble = { postMessage: (m: unknown) => aSeen.push(m) };
    Object.assign(window, { webkit: { messageHandlers: { ble } }, __seen: aSeen });
    Object.assign(window, { RequestIntentType: { 0: "RequestDevice", RequestDevice: 0, 1: "GoFullScreen", GoFullScreen: 1 }, bluefyNative: () => "bridge" });
    let n = 0;
    const request = (nIntent: number, data?: unknown) => {
      ble.postMessage({ requestId: `r${++n}`, intent: nIntent, data });
      return Promise.resolve(true);
    };
    Object.defineProperty(navigator, "bluetooth", {
      value: { getAvailability: () => request(2), setScreenDimEnabled: (b: boolean) => request(b ? 20 : 21, { enable: b }), requestDevice: () => Promise.reject(new Error("none")) },
    });
  });
  const page = await context.newPage();
  await page.goto("/settings#bluetooth");
  const lab = page.getByTestId("bluefy-lab");
  await lab.getByRole("button", { name: "Capture" }).click();
  const result = lab.getByTestId("bluefy-lab-result");
  // (the app itself asked for availability first, so the ids are not r1 / r2)
  await expect(result).toContainText(/Message 1: \{"requestId":"r\d+","intent":2\}/);
  await expect(result).toContainText(/Message 2: \{"requestId":"r\d+","intent":20,"data":\{"enable":true\}\}/);
  await lab.getByRole("button", { name: "Send intent 0" }).click();
  await expect(result).toContainText('Sent intent 0: {"requestId":"lab-0-');
  await expect(lab.getByRole("button", { name: "Send intent 1" })).toBeVisible();
  await lab.getByLabel("with data { enable: true }").check();
  await lab.getByRole("button", { name: "Send intent 1" }).click();
  await expect(result).toContainText(/Sent intent 1: \{"requestId":"lab-1-\d+","intent":1,"data":\{"enable":true\}\}/);
  await lab.getByRole("button", { name: "Injected code" }).click();
  await expect(result).toContainText('object RequestIntentType: {"0":"RequestDevice","1":"GoFullScreen","RequestDevice":0,"GoFullScreen":1}');
  await expect(result).toContainText("function bluefyNative:");
  const aSeen = await page.evaluate(() => (window as unknown as { __seen: { intent: number }[] }).__seen.map((m) => m.intent));
  expect(aSeen.slice(-4)).toEqual([2, 20, 0, 1]);
  await context.close();
});

test("a browser without getAvailability() can still connect", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "bluetooth", { value: { requestDevice: async () => Promise.reject(new Error("none")) } }));
  await openTimer(page);
  await openSettings(page, "Bluetooth");
  await expect(page.getByTestId("bt-status")).toHaveText("Not connected");
  await expect(page.getByTestId("bt-section").getByRole("button", { name: "Connect" })).toBeEnabled();
});

test("a GAN timer connects in Settings and its time is saved", async ({ page }) => {
  await fakeBluetooth(page);
  await openTimer(page);
  // Never connected on this device: no icon on the timer yet.
  await expect(page.getByTestId("bt-timer-button")).toHaveCount(0);
  await openSettings(page, "Bluetooth");
  await expect(page.getByTestId("bt-help")).toHaveCount(0);
  await page.getByTestId("bt-section").getByRole("button", { name: "Connect" }).click();
  await expect(page.getByTestId("bt-status")).toHaveText("GAN-1a2b connected");
  await page.getByRole("link", { name: "Timer" }).click();
  await expect(page.getByTestId("scramble")).not.toHaveText(/Generating/, { timeout: 20_000 });
  await expect(page.getByRole("button", { name: "GAN-1a2b connected" })).toBeVisible();

  await gan(page, 6); // hands on
  await expectPhase(page, "holding");
  await gan(page, 1); // get set
  await expectPhase(page, "ready");
  await gan(page, 3); // running
  await expectPhase(page, "running");
  // A tap on the screen does not stop it.
  await page.getByTestId("timer-surface").dispatchEvent("pointerdown", { pointerId: 1, isPrimary: true, button: 0, pointerType: "touch" });
  await page.getByTestId("timer-surface").dispatchEvent("pointerup", { pointerId: 1, isPrimary: true, button: 0, pointerType: "touch" });
  await expectPhase(page, "running");
  await gan(page, 4, [0, 12, 345 & 0xff, 345 >> 8]); // stopped at 12.345
  await expectPhase(page, "result");
  await expect(page.getByTestId("time")).toHaveText("12.345");
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 1");

  // Hands lifted too early abort the hold.
  await gan(page, 6);
  await expectPhase(page, "holding");
  await gan(page, 2);
  await expectPhase(page, "idle");

  // The timer drops out: the icon stays for a quick reconnect.
  await page.evaluate(() => (window as unknown as { __ganDrop: () => void }).__ganDrop());
  const button = page.getByRole("button", { name: "Connect Bluetooth timer" });
  await expect(button).toBeVisible();
  await button.click();
  await expect(page.getByRole("button", { name: "GAN-1a2b connected" })).toBeVisible();

  // Disconnect in Settings forgets it.
  await openSettings(page, "Bluetooth");
  await page.getByTestId("bt-section").getByRole("button", { name: "Disconnect" }).click();
  await page.getByRole("link", { name: "Timer" }).click();
  await expect(page.getByTestId("bt-timer-button")).toHaveCount(0);
});
