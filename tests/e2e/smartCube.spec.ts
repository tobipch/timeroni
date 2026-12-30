import { expect, test, type Page } from "@playwright/test";
import { formatTurn, planScramble } from "../../lib/smartcube/tracker";
import { consoleProblems, createSession, expectPhase, openSettings, openTimer, startSolve } from "./helpers";

/**
 * A fake Web Bluetooth with one smart cube, and a fake smart cube bundle (the real one needs a real cube):
 * window.__cube(sMove) sends a turn, window.__needMac makes the bundle ask for the MAC address.
 */
async function fakeCube(page: Page) {
  await page.addInitScript(() => {
    const device = Object.assign(new EventTarget(), { id: "cube-1", name: "GAN-cube", gatt: { connected: true, disconnect: () => undefined } });
    Object.defineProperty(navigator, "bluetooth", {
      value: { getAvailability: async () => true, requestDevice: async () => device, getDevices: async () => [device] },
    });
  });
  await page.route("**/vendor/cubing/smartcube.js", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `export async function connectCube(brand, onEvent, macProvider) {
        const device = await navigator.bluetooth.requestDevice({});
        const sMac = window.__needMac ? await macProvider(device.name) : null;
        if (window.__needMac && !sMac) throw new Error("no MAC");
        window.__cube = (sMove) => onEvent({ type: "move", sMove, t: performance.now() });
        window.__cubeMac = sMac;
        return { sName: device.name, sMac, requestState: async () => onEvent({ type: "state", bSolved: true }), resetSolved: async () => undefined, disconnect: () => undefined };
      }`,
    }),
  );
}

/** The cube reports quarter turns: R2 is two turns. */
async function turn(page: Page, sMoves: string) {
  for (const sMove of sMoves.split(" ").filter(Boolean)) {
    const aQuarter = sMove.endsWith("2") ? [sMove[0]!, sMove[0]!] : [sMove];
    for (const s of aQuarter) await page.evaluate((m) => (window as unknown as { __cube: (s: string) => void }).__cube(m), s);
  }
}

const inverse = (sScramble: string) =>
  sScramble
    .split(" ")
    .reverse()
    .map((s) => (s.endsWith("2") ? s : s.endsWith("'") ? s[0]! : `${s}'`))
    .join(" ");

async function connect(page: Page) {
  await openSettings(page, "Bluetooth");
  await page.getByTestId("smart-cube-section").getByRole("button", { name: "Connect" }).click();
  await expect(page.getByTestId("smart-cube-status")).toHaveText("GAN-cube connected");
  await page.getByRole("link", { name: "Timer" }).click();
  await expect(page.getByTestId("tracked-scramble")).toBeVisible({ timeout: 20_000 });
}

// The service worker would serve the real bundle from its cache, past page.route.
test.use({ serviceWorkers: "block" });

test.afterEach(async ({ page }) => {
  expect(consoleProblems(page).filter((s) => !/service worker registration (failed|blocked)/i.test(s))).toEqual([]);
});

test("3x3: the scramble is followed, the first turn starts and the solved cube stops", async ({ page }) => {
  await fakeCube(page);
  await openTimer(page);
  await connect(page);
  const sScramble = (await page.getByTestId("tracked-scramble").textContent()) ?? "";
  const aMoves = sScramble.split(" ");

  // A wrong turn asks to be undone.
  // (on another axis than the first turn, which may come with its opposite face)
  const sWrong = "UD".includes(aMoves[0]![0]!) ? "F" : "U";
  await turn(page, sWrong);
  await expect(page.getByTestId("smart-cube-line")).toContainText(`Undo: ${sWrong}'`);
  await turn(page, `${sWrong}'`);
  await expect(page.getByTestId("smart-cube-line")).toHaveCount(0);

  await turn(page, aMoves.slice(0, 3).join(" "));
  await expect(page.locator('[data-testid="tracked-scramble"] [data-status="done"]').first()).toBeVisible();
  await turn(page, aMoves.slice(3).join(" "));
  await expect(page.getByTestId("smart-cube-line")).toHaveText("Scrambled. Your first turn starts the timer.");

  const sSolution = inverse(sScramble);
  const [sFirst, ...aRest] = sSolution.split(" ");
  await turn(page, sFirst!);
  await expectPhase(page, "running");
  await turn(page, aRest.join(" "));
  await expectPhase(page, "result");
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 1");
  // The next scramble is followed from the solved cube.
  await expect(page.locator('[data-testid="tracked-scramble"] [data-status="next"]').first()).toBeVisible();
  await expect(page.getByRole("button", { name: "GAN-cube connected" })).toBeVisible();
});

test("3BLD: the timer starts on the screen and the solved cube stops it", async ({ page }) => {
  await fakeCube(page);
  await openTimer(page);
  await createSession(page, "Blind", "Standard", "3BLD");
  await connect(page);
  const sScramble = (await page.getByTestId("tracked-scramble").textContent()) ?? "";
  // Wide moves reach the cube as turns of the opposite face: send what a real cube would report.
  const plan = planScramble(sScramble)!;
  const sPhysical = plan.aGroups.flatMap((g) => g.aTurns.map(formatTurn)).join(" ");
  await turn(page, sPhysical);
  await expect(page.getByTestId("smart-cube-line")).toHaveText("Scrambled. Start the timer on the screen.");
  // Memo: the first turn does not start the timer in BLD.
  const [sFirst, ...aRest] = inverse(sPhysical).split(" ");
  await turn(page, sFirst!);
  await expectPhase(page, "idle");
  await turn(page, formatTurn({ face: sFirst![0] as "U", n: sFirst!.endsWith("'") ? 1 : sFirst!.endsWith("2") ? 2 : 3 }));
  await startSolve(page);
  await expectPhase(page, "running");
  await turn(page, `${sFirst!} ${aRest.join(" ")}`);
  await expectPhase(page, "result");
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 1");
});

test("a GAN cube asks for its MAC address once", async ({ page }) => {
  await fakeCube(page);
  await page.addInitScript(() => Object.assign(window, { __needMac: true }));
  await openTimer(page);
  await openSettings(page, "Bluetooth");
  await page.getByTestId("smart-cube-section").getByRole("button", { name: "Connect" }).click();
  const field = page.getByTestId("smart-cube-mac");
  await expect(field).toContainText("Bluetooth address of GAN-cube");
  await field.getByRole("textbox").fill("ab-cd-ef-12-34-56");
  await field.getByRole("button", { name: "Connect" }).click();
  await expect(page.getByTestId("smart-cube-status")).toHaveText("GAN-cube connected");
  expect(await page.evaluate(() => (window as unknown as { __cubeMac: string }).__cubeMac)).toBe("AB:CD:EF:12:34:56");
  // Remembered: the next connection does not ask.
  await page.getByTestId("smart-cube-section").getByRole("button", { name: "Disconnect" }).click();
  await page.getByTestId("smart-cube-section").getByRole("button", { name: "Connect" }).click();
  await expect(page.getByTestId("smart-cube-status")).toHaveText("GAN-cube connected");
  await expect(field).toHaveCount(0);
});

/** The Alg Trainer scrambles with yellow on top: the cube (white on top) reports U as D, R as L. */
const toCubeFrame = (sMoves: string) => sMoves.replace(/[UDRL]/g, (s) => ({ U: "D", D: "U", R: "L", L: "R" })[s] ?? s);

async function openTool(page: Page, sTool: RegExp) {
  await page.getByRole("link", { name: "Sessions" }).click();
  await page.getByRole("link", { name: "Tools" }).click();
  await page.getByRole("button", { name: sTool }).click();
}

test("Alg Trainer: the case scramble is followed with yellow on top, the first turn starts, the case solved stops", async ({ page }) => {
  await fakeCube(page);
  await openTimer(page);
  await connect(page);
  await openTool(page, /^Alg Trainer/);
  const tool = page.getByTestId("alg-trainer");
  await tool.getByRole("button", { name: "3x3", exact: true }).click();
  await tool.getByRole("button", { name: "PLL", exact: true }).click();
  await tool.getByRole("button", { name: /^Start/ }).click();
  const scramble = tool.getByTestId("tracked-scramble");
  await expect(scramble).toBeVisible({ timeout: 20_000 });
  const sScramble = (await scramble.textContent()) ?? "";
  await turn(page, toCubeFrame(sScramble));
  await expect(tool.getByTestId("smart-cube-line")).toHaveText("Scrambled. Your first turn starts the timer.");
  const [sFirst, ...aRest] = toCubeFrame(inverse(sScramble)).split(" ");
  const timer = tool.getByTestId("alg-timer");
  await turn(page, sFirst!);
  await expect(timer).toHaveAttribute("data-phase", "running");
  await turn(page, aRest.join(" "));
  await expect(timer).toHaveAttribute("data-phase", "result");
  // The turns are shown in the trainer's frame (yellow on top).
  const aSolve = inverse(sScramble).split(" ");
  const quarters = (a: string[]) => a.reduce((n, s) => n + (s.endsWith("2") ? 2 : 1), 0);
  const nQuarter = quarters(aSolve);
  // PLL is solved up to the last U turn (AUF): a scramble that starts with one stops before it.
  const nNoAuf = quarters(aSolve.slice(0, aSolve.length - (aSolve.at(-1)?.startsWith("U") ? 1 : 0)));
  await expect(tool.getByTestId("alg-reveal-moves")).toHaveText(new RegExp(`^Your turns \\((${nQuarter}|${nNoAuf})\\): ${aSolve[0]![0]}`));
});

test("Alg Trainer, 3BLD: white on top as on the timer, the solved cube stops", async ({ page }) => {
  await fakeCube(page);
  await openTimer(page);
  await connect(page);
  await openTool(page, /^Alg Trainer/);
  const tool = page.getByTestId("alg-trainer");
  await tool.getByRole("button", { name: "3BLD", exact: true }).click();
  await tool.getByRole("button", { name: "Orozco", exact: true }).click();
  await tool.getByRole("button", { name: /^Start/ }).click();
  const scramble = tool.getByTestId("tracked-scramble");
  await expect(scramble).toBeVisible({ timeout: 20_000 });
  const sScramble = (await scramble.textContent()) ?? "";
  await turn(page, sScramble);
  await expect(tool.getByTestId("smart-cube-line")).toHaveText("Scrambled. Your first turn starts the timer.");
  await turn(page, inverse(sScramble));
  await expect(tool.getByTestId("alg-timer")).toHaveAttribute("data-phase", "result");
});

test("Linear FMC: every turn counts, a same-direction pair is one half turn", async ({ page }) => {
  await fakeCube(page);
  await openTimer(page);
  await connect(page);
  await openTool(page, /^Linear FMC/);
  const tool = page.getByTestId("linear-fmc");
  const scramble = tool.getByTestId("tracked-scramble");
  await expect(scramble).toBeVisible({ timeout: 20_000 });
  const sScramble = (await scramble.textContent()) ?? "";
  await turn(page, sScramble);
  await expect(tool.getByTestId("linear-ready")).toBeVisible();
  const [sFirst, ...aRest] = inverse(sScramble).split(" ");
  await turn(page, sFirst!);
  await expect(tool.getByTestId("linear-count")).toHaveText("1");
  // A turn taken back still counts twice (a face that does not join the turns around it).
  const sExtra = [..."UFRDLB"].find((f) => f !== sFirst![0] && f !== aRest[0]?.[0])!;
  await turn(page, `${sExtra} ${sExtra}'`);
  await turn(page, aRest.join(" "));
  const nExpected = sScramble.split(" ").length + 2;
  await expect(tool.getByTestId("linear-result")).toContainText(`${nExpected} moves`);
  await expect(tool.getByTestId("linear-stats")).toContainText(String(nExpected));
  await tool.getByRole("button", { name: "Next scramble" }).click();
  await expect(tool.getByTestId("tracked-scramble")).toBeVisible({ timeout: 20_000 });
});
