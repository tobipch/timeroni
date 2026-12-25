import { expect, test } from "@playwright/test";
import { openTimer } from "./helpers";

// The group of a case beside its name (user request 2026-12-25).
test("Alg Trainer shows the group of a case: grid, after an attempt, Algs and Learn", async ({ page }) => {
  await openTimer(page);
  await page.goto("/tools");
  await page.getByRole("button", { name: /^Alg Trainer/ }).click();
  const tool = page.getByTestId("alg-trainer");
  await tool.getByRole("button", { name: "FTO", exact: true }).click();
  await tool.getByRole("button", { name: "TCP", exact: true }).click();
  await expect(tool.getByTestId("alg-case").first().getByTestId("alg-group")).toHaveText("Even");

  await tool.getByRole("button", { name: "None", exact: true }).click();
  await tool.getByRole("button", { name: "TCP 13", exact: true }).click();
  await tool.getByRole("button", { name: /^Start/ }).click();
  await expect(tool.getByTestId("alg-scramble")).not.toContainText("Generating");
  // Not before the attempt: that would give part of the answer away.
  await expect(tool.getByTestId("alg-group")).toHaveCount(0);
  const touch = (sType: "pointerdown" | "pointerup") => tool.getByTestId("alg-surface").dispatchEvent(sType, { pointerId: 7, pointerType: "touch", isPrimary: true, button: 0 });
  await touch("pointerdown");
  await expect(tool.getByTestId("alg-timer")).toHaveAttribute("data-phase", "ready");
  await touch("pointerup");
  await expect(tool.getByTestId("alg-timer")).toHaveAttribute("data-phase", "running");
  await page.waitForTimeout(300);
  await touch("pointerdown");
  await touch("pointerup");
  await expect(tool.getByTestId("alg-reveal").getByTestId("alg-group")).toHaveText("2-Flip");

  await tool.getByRole("button", { name: "Cases", exact: true }).click();
  await tool.getByRole("button", { name: "Algs", exact: true }).click();
  await expect(tool.getByTestId("alg-row").nth(6).getByTestId("alg-group")).toHaveText("Odd");
  await tool.getByRole("button", { name: "Learn", exact: true }).click();
  await tool.getByTestId("learn-start").click();
  await expect(tool.getByTestId("learn-new").getByTestId("alg-group")).toHaveText("Even");

  // The answer shows group and set-up under the algorithm.
  for (let n = 0; n < 2; n++) await tool.getByRole("button", { name: "Ask me later today" }).click();
  await expect(tool.getByTestId("learn-ask").getByTestId("alg-group")).toHaveCount(0);
  await tool.getByRole("button", { name: "Show algorithm" }).click();
  await expect(tool.getByTestId("learn-answer").getByTestId("alg-group")).toHaveText("Even");
  await expect(tool.getByTestId("learn-answer").getByTestId("alg-setup")).toHaveText("Setup R B' R' B");
});
