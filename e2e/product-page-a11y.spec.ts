import { expect, test } from "@playwright/test";

test("legacy product pages show the real resource and never offer a purchase", async ({ page }) => {
  const commerceRequests: string[] = [];
  await page.route(/^https:\/\/[^/]+\.(?:myshopify|shopify)\.com(?=[:/])/, async (route) => {
    commerceRequests.push(new URL(route.request().url()).origin);
    await route.abort();
  });
  await page.goto("/product/truth-weaver-notice-response-guide");
  await expect(page.getByRole("heading", { level: 1, name: "Notice Response Guide" })).toBeVisible();
  await expect(page.getByTestId("product-text-cover")).toContainText("Notice Response Guide");
  await expect(page.getByText("$15 planned · Not for sale")).toBeVisible();
  await expect(page.getByRole("button", { name: /Add to cart|Checkout/i })).toHaveCount(0);
  await page.goto("/product/truth-weaver-notice-analyzer");
  await expect(page.getByRole("heading", { level: 1, name: "Notice Snapshot" })).toBeVisible();
  await expect(page.getByText("Retired from new sales")).toBeVisible();
  await expect(page.getByRole("link", { name: "Orders and fulfillment" })).toHaveAttribute("href", "/fulfillment");
  await expect(page.getByRole("link", { name: "Explain a notice free" })).toHaveAttribute("href", "/notice-analyzer");
  await expect(page.getByTestId("cart-button")).toHaveCount(0);
  expect(commerceRequests).toEqual([]);
});

test("a missing product has a clear heading and accessible navigation", async ({ page }) => {
  await page.goto("/product/playwright-missing-test-only");
  await expect(page.getByRole("heading", { level: 1, name: "Product not found" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to shop" })).toHaveAttribute("href", "/shop");
});

test("the catalog explains the free account and links to real free tools", async ({ page }) => {
  await page.goto("/shop");
  const intro = page.getByTestId("shop-intro");
  await expect(intro).toContainText("Sign in to a free account");
  await expect(intro.getByRole("link", { name: "Start free legal research" })).toHaveAttribute("href", "/#legal-research");
  await expect(intro.getByRole("link", { name: "Review a legal notice" })).toHaveAttribute("href", "/notice-analyzer");
});
