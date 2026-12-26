import { expect, test } from "@playwright/test";

// The service worker would pass the faked /api/account on past page.route (WebKit).
test.use({ serviceWorkers: "block" });

const S_MISSING = "https://assets.worldcubeassociation.org/assets/7b5731e/assets/missing_avatar_thumb-12654dd6.png";
const S_PICTURE = "https://avatars.worldcubeassociation.org/abc123.jpg";
const S_PIXEL = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

for (const { sName, image, bLoads, bDummy } of [
  { sName: "WCA default picture", image: S_MISSING, bLoads: true, bDummy: true },
  { sName: "no picture", image: null, bLoads: true, bDummy: true },
  { sName: "picture that fails to load", image: S_PICTURE, bLoads: false, bDummy: true },
  { sName: "own picture", image: S_PICTURE, bLoads: true, bDummy: false },
]) {
  test(`account avatar: ${sName}`, async ({ page }) => {
    await page.route("**/api/account", (route) => route.fulfill({ json: { bConfigured: true, user: { id: "1", name: "Cuber", image, wcaId: "2020TEST01" } } }));
    await page.route("https://*.worldcubeassociation.org/**", (route) => (bLoads ? route.fulfill({ contentType: "image/png", body: Buffer.from(S_PIXEL, "base64") }) : route.abort()));
    await page.goto("/settings");
    const elRow = page.getByTestId("account-row");
    await expect(elRow).toContainText("Cuber");
    await expect(elRow.getByTestId("avatar-dummy")).toHaveCount(bDummy ? 1 : 0);
    await expect(elRow.locator("img")).toHaveCount(bDummy ? 0 : 1);
    await elRow.click();
    const elCard = page.getByTestId("account-hero");
    await expect(elCard).toContainText("Cuber");
    await expect(elCard.getByTestId("avatar-dummy")).toHaveCount(bDummy ? 1 : 0);
    await expect(elCard.locator("img")).toHaveCount(bDummy ? 0 : 1);
  });
}
