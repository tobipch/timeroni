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

test("without Web Bluetooth nothing about a Bluetooth timer is shown", async ({ page }) => {
  await openTimer(page);
  await expect(page.getByTestId("bt-timer-button")).toHaveCount(0);
  await openSettings(page, "General");
  await expect(page.getByText("Bluetooth Timer")).toHaveCount(0);
});

test("a GAN timer connects in Settings and its time is saved", async ({ page }) => {
  await fakeBluetooth(page);
  await openTimer(page);
  // Never connected on this device: no icon on the timer yet.
  await expect(page.getByTestId("bt-timer-button")).toHaveCount(0);
  await openSettings(page, "General");
  await page.getByRole("button", { name: "Connect Bluetooth Timer" }).click();
  await expect(page.getByTestId("bt-timer-info")).toContainText("GAN-1a2b connected");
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
  await openSettings(page, "General");
  await page.getByRole("button", { name: "Disconnect Bluetooth Timer" }).click();
  await page.getByRole("link", { name: "Timer" }).click();
  await expect(page.getByTestId("bt-timer-button")).toHaveCount(0);
});
