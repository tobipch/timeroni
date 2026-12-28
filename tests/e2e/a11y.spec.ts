import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { openTimer, seedSolves } from "./helpers";

/** Automated accessibility check (WCAG 2.1 A/AA: contrast, names, roles, ...) of every page in both themes. */
for (const colorScheme of ["dark", "light"] as const) {
  test(`pages have no WCAG A/AA violations (${colorScheme})`, async ({ page }) => {
    // Reduced motion: the tutorial cards then show their fixed still frame instead of a random moment.
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await openTimer(page);
    const aReport: string[] = [];
    for (const sPath of ["/", "/times", "/stats", "/sessions", "/settings", "/settings#sync", "/settings#general", "/settings#appearance", "/settings#bluetooth", "/settings#stackmat", "/settings#updates", "/settings#tutorials", "/settings#gestures", "/settings#tutorial-basics", "/settings#tutorial-setup", "/settings#tutorial-tool-prestige", "/settings#tutorial-tool-battle", "/settings#about", "/tools", "/export", "/import"]) {
      if (sPath !== "/") await page.goto(sPath);
      await page.waitForLoadState("networkidle");
      const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      for (const v of result.violations) aReport.push(`${sPath}: ${v.id} (${v.impact}) ${v.nodes.map((n) => n.target.join(" ")).slice(0, 4).join(" | ")}`);
    }
    expect(aReport).toEqual([]);
  });

  test(`the big time trend has no WCAG A/AA violations (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await openTimer(page);
    await seedSolves(page, Array.from({ length: 40 }, (_, i) => 12_000 + ((i * 7919) % 3000)));
    await page.goto("/stats");
    await page.getByTestId("trend-chart").click();
    const sheet = page.getByRole("dialog", { name: "Time Trend" });
    for (const bMarked of [false, true]) {
      if (bMarked) await sheet.getByTestId("trend-plot").press("ArrowLeft");
      await expect(sheet.getByTestId("trend-marker")).toHaveCount(bMarked ? 1 : 0);
      const result = await new AxeBuilder({ page }).include("[data-testid=time-trend-sheet]").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      expect(result.violations.map((v) => `${v.id} ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
    }
  });
}
