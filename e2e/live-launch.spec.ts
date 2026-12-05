import { expect, test, type Page } from "@playwright/test";

const liveUrl = process.env.TRUTH_WEAVER_LIVE_URL;
const companyOrigins = new Set([
  "https://truthweaver.jussco.company",
  "https://www.truthweaver.jussco.company",
]);
const previewOrigin = "https://fcr-truth-weaver.lovable.app";

async function openLivePath(page: Page, path: string, base = liveUrl) {
  if (!base) throw new Error("TRUTH_WEAVER_LIVE_URL is required");
  const start = new URL(base);
  expect(
    (companyOrigins.has(start.origin) || start.origin === previewOrigin) &&
      !start.username && !start.password,
    "Live smoke tests must start at an approved HTTPS origin",
  ).toBe(true);

  const response = await page.goto(new URL(path, start).href, { waitUntil: "domcontentloaded" });
  const final = new URL(page.url());
  const allowed = companyOrigins.has(start.origin) ? companyOrigins.has(final.origin) : final.origin === previewOrigin;
  expect(allowed, `Unexpected live origin: ${final.origin}`).toBe(true);
  expect(response?.ok(), `Live document HTTP status: ${response?.status() ?? "missing"}`).toBe(true);
  expect(final.pathname.replace(/\/$/, "") || "/").toBe(path);
}

test.describe("Truth Weaver live domain (read-only)", () => {
  test.skip(!liveUrl, "Set TRUTH_WEAVER_LIVE_URL to run the deployed-site checks.");

  test("loads the public homepage through the approved domain", async ({ page }) => {
    await openLivePath(page, "/");
    await expect(page.getByRole("heading", { name: /Understand the law/i, level: 1 })).toBeVisible();
    await expect(page.getByTestId("triage-input")).toBeVisible();
    if (liveUrl && companyOrigins.has(new URL(liveUrl).origin)) {
      // Public company aliases remain real entry points; do not normalize them before navigation.
      for (const origin of companyOrigins) {
        if (origin !== new URL(liveUrl).origin) await openLivePath(page, "/", origin);
      }
    }
  });

  test("serves the real Shop page and reports the catalog truthfully", async ({ page }) => {
    await openLivePath(page, "/shop");
    await expect(page.getByRole("heading", { name: "The Counsel Store" })).toBeVisible();
    const catalog = page.locator("[data-product-grid], [data-shop-unavailable]");
    await expect(catalog).toBeVisible({ timeout: 30_000 });
    if (await page.locator("[data-shop-unavailable]").isVisible()) {
      // An empty catalog is acceptable before launch; a failed API is not.
      await expect(page.locator("[data-shop-unavailable]")).toContainText("No products found");
    }
  });

  test("serves Notice Analyzer with a usable input, without submitting private data", async ({ page }) => {
    await openLivePath(page, "/notice-analyzer");
    await expect(page.getByTestId("notice-analyzer-form")).toBeVisible();
    // SSR markup is inert until the real React input handlers hydrate. Wait for that
    // user-facing readiness signal instead of racing the initial client render.
    await expect(page.locator('input[type="file"]')).toBeEnabled({ timeout: 20_000 });
    await page.getByTestId("notice-text").fill(
      "Example notice for browser verification only. No real legal information or private details are included.",
    );
    await expect(page.getByTestId("notice-text")).toHaveValue(/Example notice for browser verification/);
    // Deployed source may lag GitHub's main. This is a read-only live smoke
    // test; the new consent/date validation is asserted against local head.
    await expect(page.getByTestId("analyze-notice")).toBeVisible();
  });
});
