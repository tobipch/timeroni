import { expect, test, type Page } from "@playwright/test";
import { expandAlg } from "../../lib/algs/notation";
import { nxnAfter, nxnSolvesExactly } from "../../lib/algs/nxn";
import { consoleProblems, openTimer } from "./helpers";

// 3BLD in the Alg Trainer: commutators, M2, Orozco, parities (user requests 2026-12-30).

async function openBld(page: Page) {
  await openTimer(page);
  await page.goto("/tools");
  await page.getByRole("button", { name: /^Alg Trainer/ }).click();
  const tool = page.getByTestId("alg-trainer");
  await tool.getByRole("button", { name: "3BLD", exact: true }).click();
  return tool;
}

for (const { sSet, sLabel, sAfter } of [
  { sSet: "Edge comms", sLabel: /^UF [A-X]{2}$/, sAfter: "" },
  { sSet: "M2", sLabel: /^Target [A-X]$/, sAfter: " M2" },
  { sSet: "Orozco", sLabel: /^(1st target|2nd target|Twist) [A-X]$/, sAfter: "" },
  { sSet: "Parities", sLabel: /^UFR U.-.. [A-X]$/, sAfter: "" },
])
  test(`3BLD, ${sSet}: the algorithm shown solves the scramble shown`, async ({ page }) => {
    const aProblems = consoleProblems(page);
    const tool = await openBld(page);
    await tool.getByRole("button", { name: sSet, exact: true }).click();
      await tool.getByRole("button", { name: /^Start/ }).click();
    const scramble = tool.getByTestId("alg-scramble");
    await expect(scramble).not.toContainText("Generating", { timeout: 20_000 });
    const sScramble = ((await scramble.textContent()) ?? "").trim();
    const touch = (sType: "pointerdown" | "pointerup") => tool.getByTestId("alg-surface").dispatchEvent(sType, { pointerId: 7, pointerType: "touch", isPrimary: true, button: 0 });
    await touch("pointerdown");
    await expect(tool.getByTestId("alg-timer")).toHaveAttribute("data-phase", "ready");
    await touch("pointerup");
    await page.waitForTimeout(300);
    await touch("pointerdown");
    await touch("pointerup");
    const reveal = tool.getByTestId("alg-reveal");
    await expect(reveal.getByText(sLabel).first()).toBeVisible();
    const sAlg = ((await reveal.getByTestId("alg-reveal-alg").textContent()) ?? "").trim();
    const read = expandAlg(sAlg);
    if ("sBad" in read) throw new Error(`cannot read ${sAlg}`);
    expect(nxnSolvesExactly(3, nxnAfter(3, sScramble), read.sMoves + sAfter), `${sScramble} / ${sAlg}`).toBe(true);
    // A commutator is spelled out below it.
    if (/[:,]/.test(sAlg)) await expect(reveal.getByTestId("alg-moves")).toHaveText(`Moves ${read.sMoves}`);
    expect(aProblems).toEqual([]);
  });

test("3BLD: buffer order and letters change the list, an own commutator is checked, Learn asks with the letters", async ({ page }) => {
  const tool = await openBld(page);
  await tool.getByRole("button", { name: "Buffers and letters" }).click();
  const sheet = page.getByTestId("bld-settings");
  await sheet.getByRole("button", { name: "UB up" }).click();
  await expect(sheet.getByRole("region", { name: "Edges" }).getByRole("listitem").first()).toContainText("UB");
  await sheet.getByLabel("Letter of UR", { exact: true }).fill("q");
  await sheet.getByLabel("Letter of UR", { exact: true }).press("Enter");
  await expect(sheet.getByLabel("Letter of UR", { exact: true })).toHaveValue("Q");
  await page.getByRole("button", { name: "Close" }).last().click();

  // Kept after a reload.
  await page.goto("/tools");
  await page.getByRole("button", { name: /^Alg Trainer/ }).click();
  await tool.getByRole("button", { name: "3BLD", exact: true }).click();
  await tool.getByRole("button", { name: "Edge comms", exact: true }).click();
  await tool.getByRole("button", { name: "Algs", exact: true }).click();
  await tool.getByPlaceholder("Search cases or moves").fill("UB QC");
  await expect(tool.getByTestId("alg-row")).toHaveCount(1);
  await tool.getByTestId("alg-row").click();
  const dialog = page.getByRole("dialog", { name: "UB QC" });
  await dialog.getByText("Your own").click();
  const field = dialog.getByRole("textbox");
  await field.fill("[R, U]");
  await expect(dialog.getByText("Doesn't solve this case")).toBeVisible();
  // UB -> UR -> UF, written as a commutator.
  await field.fill("(R2 U'): [S, R2]");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(tool.getByTestId("alg-row")).toContainText("(R2 U'): [S, R2]");

  await tool.getByRole("button", { name: "Learn", exact: true }).click();
  await tool.getByTestId("learn-start").click();
  await expect(tool.getByTestId("learn-new")).toContainText("UB ");
  await expect(tool.getByTestId("learn-new").getByTestId("alg-setup")).toBeVisible();
});
