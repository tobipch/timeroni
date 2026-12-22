import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { openTimer } from "./helpers";

/** Automated accessibility check (WCAG 2.1 A/AA: contrast, names, roles, ...) of every page in both themes. */
for (const colorScheme of ["dark", "light"] as const) {
  test(`pages have no WCAG A/AA violations (${colorScheme})`, async ({ page }) => {
    // Reduced motion: the tutorial cards then show their fixed still frame instead of a random moment.
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await openTimer(page);
    const aReport: string[] = [];
    for (const sPath of ["/", "/times", "/stats", "/sessions", "/settings", "/settings#sync", "/settings#general", "/settings#appearance", "/settings#bluetooth", "/settings#updates", "/settings#tutorials", "/settings#gestures", "/settings#tutorial-basics", "/settings#tutorial-setup", "/settings#tutorial-tool-prestige", "/settings#tutorial-tool-battle", "/settings#about", "/tools", "/export", "/import"]) {
      if (sPath !== "/") await page.goto(sPath);
      await page.waitForLoadState("networkidle");
      const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      for (const v of result.violations) aReport.push(`${sPath}: ${v.id} (${v.impact}) ${v.nodes.map((n) => n.target.join(" ")).slice(0, 4).join(" | ")}`);
    }
    expect(aReport).toEqual([]);
  });
}
