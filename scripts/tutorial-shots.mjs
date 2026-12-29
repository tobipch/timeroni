/**
 * Screenshots of the real tools for the tool tutorials (user request 2026-12-21: "more real examples and
 * screenshots from the tools"). Writes public/tutorials/<name>.webp and lib/tutorials/shots.json (where to tap,
 * as fractions of the picture). Needs a running production server; room tools get a mocked API.
 *
 *   npm run build && npx next start -p 3211 &
 *   node scripts/tutorial-shots.mjs http://localhost:3211 [name ...]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import sharp from "sharp";

const S_BASE = process.argv[2] ?? "http://localhost:3211";
const A_ONLY = process.argv.slice(3);
/** Same 2:3 shape as the tutorial scenes (280 x 420). */
const N_W = 390;
const N_H = 585;

const PID = "tutorialPlayer000001";
const TOKEN = "tutorialToken0000000000000000000000001";

async function newPage(browser, mStorage = {}) {
  const context = await browser.newContext({
    viewport: { width: N_W, height: N_H },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    colorScheme: "dark",
    reducedMotion: "reduce",
    // The service worker would serve the real smart cube bundle past page.route.
    serviceWorkers: "block",
  });
  // Seeds once per page (later navigations keep what the app wrote).
  await context.addInitScript((m) => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    for (const [sKey, sValue] of Object.entries(m)) localStorage.setItem(sKey, sValue);
  }, mStorage);
  const page = await context.newPage();
  await page.goto(`${S_BASE}/`);
  await page.getByTestId("session-picker").filter({ hasNotText: "Loading" }).waitFor();
  return page;
}

async function openTool(page, sId) {
  await page.goto(`${S_BASE}/tools#${sId}`);
  await page.waitForTimeout(800);
}

/** Centre of an element as fractions of the picture. */
async function mark(locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error("mark target not visible");
  return [round((box.x + box.width / 2) / N_W), round((box.y + box.height / 2) / N_H)];
}
const round = (n) => Math.round(n * 1000) / 1000;

async function touch(page, sTestId, sType, nX = 195, nY = 420) {
  await page.evaluate(
    ([sTestId, sType, nX, nY]) => {
      const el = document.querySelector(`[data-testid=${sTestId}]`);
      if (!el) throw new Error(`${sTestId} missing`);
      el.dispatchEvent(new PointerEvent(sType, { pointerId: 7, pointerType: "touch", isPrimary: true, button: 0, clientX: nX, clientY: nY, bubbles: true, cancelable: true }));
    },
    [sTestId, sType, nX, nY],
  );
}

/** Hold, let go, wait nMs, tap: a solve of about nMs on a tool's timer surface. */
async function solve(page, sSurface, nMs) {
  await touch(page, sSurface, "pointerdown");
  await page.waitForTimeout(700);
  await touch(page, sSurface, "pointerup");
  await page.waitForTimeout(nMs);
  await touch(page, sSurface, "pointerdown");
  await touch(page, sSurface, "pointerup");
  await page.waitForTimeout(400);
}

const PLAYERS = [
  { pid: PID, name: "Tobi" },
  { pid: "annaPlayer0000000001", name: "Anna" },
  { pid: "lucaPlayer0000000001", name: "Luca" },
  { pid: "miaPlayer00000000001", name: "Mia" },
];
const S_SCRAMBLE = "R2 U' F2 D L2 B2 U2 R' F D2 L' U B2 R2 F' D";

/** A Cube Battle room answered by a fake /api/battle (the tool needs a database otherwise). */
async function battleRoom(page, { mode = "battle", aTimes = [[9814, 10423, 11207]] } = {}) {
  const aMembers = PLAYERS.slice(0, 3).map((p) => ({ ...p, bActive: true, nSince: 1 }));
  const rounds = aTimes.map((aMs, i) => ({ n: i + 1, event: "333", scramble: S_SCRAMBLE, mode, entries: aMembers.map((m, j) => ({ pid: m.pid, name: m.name, ms: aMs[j] })) }));
  const state = { code: "KXPT", nVersion: 9, nRound: rounds.length + 1, event: "333", mode, sScramble: S_SCRAMBLE, notice: null, members: aMembers, aSubmitted: [], nMyMs: null, rounds };
  await page.route("**/api/battle", (route) => route.fulfill({ json: { bUnchanged: false, state } }));
}

/** A Manchester Prestige room answered by a fake /api/prestige. */
async function prestigeRoom(page, { aTimes = [], story = null, nShown = aTimes.length } = {}) {
  const aMembers = PLAYERS.map((p) => ({ ...p, bActive: true, nSince: 1 }));
  const sRoster = aMembers.map((m) => m.pid).sort().join(",");
  const rounds = aTimes.map((aMs, i) => ({ n: i + 1, roster: sRoster, entries: aMembers.map((m, j) => ({ pid: m.pid, name: m.name, ms: aMs[j] })) }));
  let n = nShown;
  await page.route("**/api/prestige", (route) =>
    route.fulfill({ json: { bUnchanged: false, state: { code: "MPRS", nVersion: 9 + n, nRound: n + 1, story, members: aMembers, aSubmitted: [], nMyMs: null, rounds: rounds.slice(0, n) } } }),
  );
  return { showAll: () => (n = rounds.length) };
}

const M_SEEDS = {
  battleRoom: { "timeroni.battle.v1": JSON.stringify({ pid: PID, token: TOKEN, name: "Tobi", room: "KXPT" }) },
  battleRound: { "timeroni.battle.v1": JSON.stringify({ pid: PID, token: TOKEN, name: "Tobi", room: "KXPT" }) },
  battleTogether: { "timeroni.battle.v1": JSON.stringify({ pid: PID, token: TOKEN, name: "Tobi", room: "KXPT" }) },
  prestigeRoom: { "timeroni.prestige.v1": JSON.stringify({ pid: PID, token: TOKEN, name: "Tobi", lang: "en", room: "MPRS", bSound: false, bSecret: false }) },
  prestigeRounding: { "timeroni.prestige.v1": JSON.stringify({ pid: PID, token: TOKEN, name: "Tobi", lang: "en", room: "MPRS", bSound: false, bSecret: false, bCount: true }) },
  prestigeStory: { "timeroni.prestige.v1": JSON.stringify({ pid: PID, token: TOKEN, name: "Tobi", lang: "en", room: "MPRS", bSound: false, bSecret: false }) },
  fmcSolve: {
    "timeroni.linearFmc.v1": JSON.stringify(
      [31, 27, null, 35, 29, 33].map((nMoves, i) => ({ nMoves, nMs: 70_000 + i * 9000, sScramble: S_SCRAMBLE, sSolution: "R U R'", nAt: 1_766_000_000_000 - i * 86_400_000 })),
    ),
  },
};

/** Fake Web Bluetooth with one GAN smart cube, and a fake smart cube bundle (as in tests/e2e/smartCube.spec.ts). */
async function fakeCube(page) {
  await page.addInitScript(() => {
    const device = Object.assign(new EventTarget(), { id: "cube-1", name: "GAN 356 i3", gatt: { connected: true, disconnect: () => undefined } });
    Object.defineProperty(navigator, "bluetooth", { value: { getAvailability: async () => true, requestDevice: async () => device, getDevices: async () => [device] } });
  });
  await page.route("**/vendor/cubing/smartcube.js", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `export async function connectCube(brand, onEvent) {
        const device = await navigator.bluetooth.requestDevice({});
        window.__cube = (sMove) => onEvent({ type: "move", sMove, t: performance.now() });
        return { sName: device.name, sMac: null, requestState: async () => onEvent({ type: "state", bSolved: true }), resetSolved: async () => undefined, disconnect: () => undefined };
      }`,
    }),
  );
}

async function cubeTurns(page, sMoves) {
  for (const sMove of sMoves.split(" ").filter(Boolean)) {
    const aQuarter = sMove.endsWith("2") ? [sMove[0], sMove[0]] : [sMove];
    for (const s of aQuarter) await page.evaluate((m) => window.__cube(m), s);
  }
}

async function connectCube(page) {
  await page.goto(`${S_BASE}/settings#bluetooth`);
  await page.getByTestId("smart-cube-section").getByRole("button", { name: "Connect" }).click();
  await page.getByTestId("smart-cube-status").filter({ hasText: "connected" }).waitFor();
}

const M_SHOTS = {
  async algsPick(page) {
    await openTool(page, "algs");
    const tool = page.getByTestId("alg-trainer");
    await tool.getByRole("button", { name: "3x3", exact: true }).click();
    await tool.getByRole("button", { name: "PLL", exact: true }).click();
    await tool.getByRole("button", { name: "None" }).click();
    for (const s of ["T perm", "Y perm", "Ua perm", "Ub perm", "Aa perm", "Ab perm", "Jb perm"]) await tool.getByRole("button", { name: s }).click();
    return [await mark(tool.getByRole("button", { name: /^Start/ }))];
  },
  async algsTrain(page) {
    await openTool(page, "algs");
    const tool = page.getByTestId("alg-trainer");
    await tool.getByRole("button", { name: "3x3", exact: true }).click();
    await tool.getByRole("button", { name: "PLL", exact: true }).click();
    await tool.getByRole("button", { name: "None" }).click();
    await tool.getByRole("button", { name: "T perm" }).click();
    await tool.getByRole("button", { name: /^Start/ }).click();
    await tool.getByTestId("alg-scramble").filter({ hasNotText: "Generating" }).waitFor({ timeout: 20_000 });
    await solve(page, "alg-surface", 1880);
    await tool.getByTestId("alg-reveal-name").waitFor();
    return [];
  },
  async algsOnce(page) {
    await openTool(page, "algs");
    const tool = page.getByTestId("alg-trainer");
    await tool.getByRole("button", { name: "3x3", exact: true }).click();
    await tool.getByRole("button", { name: "PLL", exact: true }).click();
    await tool.getByRole("button", { name: "None" }).click();
    for (const s of ["T perm", "Y perm", "Ua perm", "Ub perm", "Aa perm", "Ab perm", "Jb perm"]) await tool.getByRole("button", { name: s }).click();
    await tool.getByRole("switch", { name: "Each case once" }).click();
    await tool.getByRole("button", { name: /^Start/ }).click();
    for (const nMs of [2150, 1720]) {
      await tool.getByTestId("alg-scramble").filter({ hasNotText: "Generating" }).waitFor({ timeout: 20_000 });
      await solve(page, "alg-surface", nMs);
    }
    return [await mark(tool.getByRole("button", { name: "Redo later" }))];
  },
  async algsOwn(page) {
    await openTool(page, "algs");
    const tool = page.getByTestId("alg-trainer");
    await tool.getByRole("button", { name: "3x3", exact: true }).click();
    await tool.getByRole("button", { name: "PLL", exact: true }).click();
    await tool.getByRole("button", { name: "Algs", exact: true }).click();
    await tool.getByTestId("alg-row").filter({ hasText: "T perm" }).click();
    const sheet = page.getByTestId("alg-sheet");
    await sheet.getByRole("button", { name: "Your own" }).click();
    await sheet.getByLabel("Your algorithm").fill("U2 y2 L' U' L U L F' L2 U L U L' U' L F");
    await sheet.getByTestId("alg-check").filter({ hasText: "Solves this case" }).waitFor();
    await sheet.getByRole("button", { name: "Save" }).scrollIntoViewIfNeeded();
    return [await mark(sheet.getByRole("button", { name: "Save" }))];
  },
  async solverSteps(page) {
    await openTool(page, "solver");
    await page.getByLabel("SCRAMBLE").fill(S_SCRAMBLE);
    await page.waitForTimeout(2500);
    return [await mark(page.getByRole("button", { name: "XCross", exact: true }))];
  },
  async solverColours(page) {
    await openTool(page, "solver");
    await page.getByLabel("SCRAMBLE").fill(S_SCRAMBLE);
    await page.getByRole("button", { name: "XCross", exact: true }).click();
    await page.getByRole("button", { name: "White / yellow", exact: true }).click();
    await page.waitForTimeout(3000);
    return [await mark(page.getByRole("button", { name: "White / yellow", exact: true }))];
  },
  async goalsSet(page) {
    await openTool(page, "goals");
    await page.getByRole("button", { name: "+ Goal" }).click();
    const form = page.getByTestId("goal-form");
    await form.getByRole("button", { name: "Average", exact: true }).click();
    await form.getByRole("combobox").first().selectOption("12");
    await form.getByPlaceholder("11.80").fill("15.00");
    await form.getByRole("checkbox").first().check();
    return [await mark(form.getByRole("button", { name: "Save Goal" }))];
  },
  async goalsReach(page) {
    await openTool(page, "goals");
    await page.getByRole("button", { name: "+ Goal" }).click();
    const form = page.getByTestId("goal-form");
    await form.getByRole("button", { name: "Solves", exact: true }).click();
    await form.getByRole("textbox").first().fill("1");
    await form.getByRole("checkbox").first().check();
    await form.getByRole("button", { name: "Save Goal" }).click();
    await page.goto(`${S_BASE}/`);
    await page.getByTestId("scramble").filter({ hasNotText: "Generating" }).waitFor({ timeout: 20_000 });
    await solve(page, "timer-surface", 2400);
    await page.getByTestId("goal-toast").waitFor();
    return [];
  },
  async fmcConnect(page) {
    await fakeCube(page);
    await connectCube(page);
    return [await mark(page.getByTestId("smart-cube-status"))];
  },
  async fmcSolve(page) {
    await fakeCube(page);
    await connectCube(page);
    // In-app navigation: a reload would drop the cube connection.
    await page.getByRole("link", { name: "Sessions" }).click();
    await page.getByRole("link", { name: "Tools" }).click();
    await page.getByRole("button", { name: /^Linear FMC/ }).click();
    const tool = page.getByTestId("linear-fmc");
    const scramble = tool.getByTestId("tracked-scramble");
    await scramble.waitFor({ timeout: 20_000 });
    await cubeTurns(page, (await scramble.textContent()) ?? "");
    await tool.getByTestId("linear-ready").waitFor();
    await cubeTurns(page, "R U R' F2 D L' B U2 R");
    await page.waitForTimeout(600);
    return [await mark(tool.getByTestId("linear-count"))];
  },
  async battleRoom(page) {
    await battleRoom(page, { aTimes: [] });
    await openTool(page, "battle");
    await page.getByRole("button", { name: "Invite" }).click();
    await page.waitForTimeout(600);
    return [];
  },
  async battleRound(page) {
    await battleRoom(page, { aTimes: [[11020, 12310, 10950], [10480, 11870, 12020], [9814, 10423, 11207]] });
    await openTool(page, "battle");
    await page.getByRole("button", { name: "Standings" }).click();
    await page.waitForTimeout(600);
    return [];
  },
  async battleTogether(page) {
    await battleRoom(page, { mode: "team", aTimes: [[10920, 11410, 11630], [9814, 10423, 11207]] });
    await openTool(page, "battle");
    await page.waitForTimeout(600);
    return [await mark(page.getByRole("button", { name: "Together" }))];
  },
  async versusSetup(page) {
    await openTool(page, "versus");
    await page.getByRole("button", { name: "+ New Versus Session" }).click();
    await page.getByPlaceholder("Player 1", { exact: true }).fill("Anna");
    await page.getByPlaceholder("Player 2", { exact: true }).fill("Luca");
    await page.getByRole("dialog").locator("form").evaluate((el) => el.scrollTo(0, 0));
    await page.waitForTimeout(300);
    return [await mark(page.getByRole("group", { name: "Players" }).getByRole("button", { name: "2" }))];
  },
  async versusRace(page) {
    await openTool(page, "versus");
    await page.getByRole("button", { name: "+ New Versus Session" }).click();
    await page.getByPlaceholder("Player 1", { exact: true }).fill("Anna");
    await page.getByPlaceholder("Player 2", { exact: true }).fill("Luca");
    await page.getByRole("button", { name: "Create" }).click();
    await page.getByTestId("versus-scramble-1").filter({ hasNotText: "Generating" }).waitFor({ timeout: 20_000 });
    await touch(page, "versus-surface-0", "pointerdown", 195, 100);
    await touch(page, "versus-surface-1", "pointerdown", 195, 480);
    await page.waitForTimeout(700);
    await touch(page, "versus-surface-0", "pointerup", 195, 100);
    await touch(page, "versus-surface-1", "pointerup", 195, 480);
    await page.waitForTimeout(1600);
    await touch(page, "versus-surface-1", "pointerdown", 195, 480);
    await touch(page, "versus-surface-1", "pointerup", 195, 480);
    await page.waitForTimeout(500);
    await touch(page, "versus-surface-0", "pointerdown", 195, 100);
    await touch(page, "versus-surface-0", "pointerup", 195, 100);
    await page.waitForTimeout(500);
    return [];
  },
  async prestigeRoom(page) {
    await prestigeRoom(page, { aTimes: [[12530, 11440, 9870, 13120]] });
    await openTool(page, "prestige");
    await page.getByTestId("mp-code").waitFor();
    await page.waitForTimeout(800);
    return [await mark(page.getByTestId("mp-code"))];
  },
  async prestigeRounding(page) {
    // The round closes while the room is open: its result slides in, the sum still to be counted.
    const room = await prestigeRoom(page, { aTimes: [[12530, 11440, 9870, 13120], [10510, 12470, 11930, 9240]], nShown: 1 });
    await openTool(page, "prestige");
    await page.getByTestId("mp-room").waitFor();
    room.showAll();
    await page.getByTestId("mp-count").waitFor();
    await page.waitForTimeout(600);
    return [];
  },
  async prestigeStory(page) {
    await prestigeRoom(page, { aTimes: [[12530, 11440, 9870, 13120]], story: { bOn: true, nStart: 1, nSeed: 42, level: "medium" } });
    await openTool(page, "prestige");
    await page.waitForTimeout(1500);
    return [];
  },
  async timerOnly(page) {
    await openTool(page, "timer");
    await solve(page, "timer-only-surface", 8400);
    return [];
  },
  async scrambleOnly(page) {
    await openTool(page, "scramble");
    await page.getByRole("button", { name: "Next scramble" }).filter({ hasNotText: "Generating" }).waitFor();
    await page.waitForTimeout(1500);
    return [await mark(page.getByRole("button", { name: "Next scramble" }))];
  },
  async generator(page) {
    await openTool(page, "generator");
    await page.getByLabel("Number of scrambles").fill("12");
    await page.getByRole("button", { name: "Generate" }).click();
    await page.getByText("Success!").waitFor({ timeout: 30_000 });
    return [await mark(page.getByRole("button", { name: "Share" }))];
  },
  async calculator(page) {
    await openTool(page, "calculator");
    for (const sTime of ["11.48", "12.03", "10.87", "11.95", "13.20"]) {
      await page.getByLabel("Time", { exact: true }).fill(sTime);
      await page.getByLabel("Time", { exact: true }).press("Enter");
    }
    await page.getByTestId("calculator-result").waitFor();
    return [];
  },
};

const S_MARKS = "lib/tutorials/shots.json";
const browser = await chromium.launch();
mkdirSync("public/tutorials", { recursive: true });
// Partial runs keep the other shots' marks.
const mMarks = existsSync(S_MARKS) ? JSON.parse(readFileSync(S_MARKS, "utf8")) : {};
for (const [sName, shoot] of Object.entries(M_SHOTS)) {
  if (A_ONLY.length > 0 && !A_ONLY.includes(sName)) continue;
  const page = await newPage(browser, M_SEEDS[sName]);
  mMarks[sName] = await shoot(page);
  const png = await page.screenshot();
  await sharp(png).resize(560, 840).webp({ quality: 72 }).toFile(`public/tutorials/${sName}.webp`);
  await page.context().close();
  console.log(sName, mMarks[sName]);
}
await browser.close();
const mSorted = Object.fromEntries(Object.keys(M_SHOTS).filter((s) => s in mMarks).map((s) => [s, mMarks[s]]));
writeFileSync(S_MARKS, `${JSON.stringify(mSorted)}\n`);
