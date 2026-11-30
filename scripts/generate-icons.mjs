// Renders scripts/icon.svg into the PNG icons in public/icons (run once after changing the SVG:
// `node scripts/generate-icons.mjs`). Uses the Playwright Chromium already used for E2E tests.
import { chromium } from "@playwright/test";
import { readFile } from "node:fs/promises";

const sSvg = await readFile(new URL("./icon.svg", import.meta.url), "utf8");
const aTargets = [
  { sFile: "public/icons/icon-192.png", nSize: 192, nInset: 0 },
  { sFile: "public/icons/icon-512.png", nSize: 512, nInset: 0 },
  // Maskable: content inside the 80 % safe zone, background fills the rest.
  { sFile: "public/icons/maskable-512.png", nSize: 512, nInset: 0.1 },
  { sFile: "public/icons/apple-touch-icon.png", nSize: 180, nInset: 0 },
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const { sFile, nSize, nInset } of aTargets) {
  const nPad = Math.round(nSize * nInset);
  await page.setViewportSize({ width: nSize, height: nSize });
  await page.setContent(
    `<html><body style="margin:0;background:#0b0d10"><div style="padding:${nPad}px;width:${nSize - 2 * nPad}px;height:${nSize - 2 * nPad}px">${sSvg.replace("<svg ", '<svg width="100%" height="100%" ')}</div></body></html>`,
  );
  await page.screenshot({ path: sFile, omitBackground: false });
  console.log(`wrote ${sFile}`);
}
await browser.close();
