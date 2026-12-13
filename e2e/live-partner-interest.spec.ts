import { expect, test } from "@playwright/test";

// Read-only checks of the deployed partner-lawyer path. Never submits real data.
// Enabled by the scheduled live-smoke workflow once the feature is deployed.
const liveUrl = process.env.TRUTH_WEAVER_LIVE_URL;
const expectPartner = process.env.TRUTH_WEAVER_EXPECT_PARTNER_INTEREST === "true";
const permittedOrigins = new Set(["https://truthweaver.jussco.company", "https://www.truthweaver.jussco.company"]);
function live(path: string) {
  if (!liveUrl) throw new Error("TRUTH_WEAVER_LIVE_URL is required");
  const base = new URL(liveUrl);
  if (!permittedOrigins.has(base.origin) || base.username || base.password) throw new Error("Live smoke requires an approved HTTPS origin");
  return new URL(path, base).href;
}

test.describe("Truth Weaver live lawyer pages (read-only)", () => {
  test.skip(!liveUrl, "Set TRUTH_WEAVER_LIVE_URL to run the deployed-site checks.");

  test("serves /lawyers with the free explainer, fee disclosure and no fabricated profiles", async ({ page }) => {
    await page.goto(live("/lawyers"), { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: "Human help, with clear fees" })).toBeVisible();
    await expect(page.getByText(/Your explainer stays free/)).toBeVisible();
    await expect(page.getByText(/No partner lawyers are available to request/)).toBeVisible();
    await expect(page.getByText(/Legal fee sharing is disabled everywhere/)).toBeAttached();
  });

  test("offers partner interest and keeps the form behind sign-in", async ({ page }) => {
    test.skip(!expectPartner, "Enable after the partner-interest release is deployed.");
    await page.goto(live("/lawyers"), { waitUntil: "domcontentloaded" });
    const cta = page.getByTestId("partner-interest-cta");
    await expect(cta).toBeVisible();
    await expect(cta.getByRole("link", { name: "Express partner interest" })).toHaveAttribute("href", "/partner-interest");
    await page.goto(live("/partner-interest"), { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(/\/login\?redirect=%2Fpartner-interest|\/login\?redirect=\/partner-interest/, { timeout: 20_000 });
  });
});
