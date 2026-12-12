import { expect, test, type Page } from "@playwright/test";

async function denyShopify(page: Page) {
  const requests: string[] = [];
  await page.route(/^https:\/\/[^/]+\.(?:myshopify|shopify)\.com(?=[:/])/, async (route) => {
    requests.push(new URL(route.request().url()).origin);
    await route.abort();
  });
  return requests;
}

test("free legal research and scanning never contact Shopify, even with a saved cart", async ({ page }) => {
  const commerceRequests = await denyShopify(page);
  await page.addInitScript(() => {
    localStorage.setItem("shopify-cart", JSON.stringify({
      state: { cartId: "gid://shopify/Cart/legacy-browser-fixture", items: [], checkoutUrl: null },
      version: 0,
    }));
  });
  await page.goto("/");
  const issue = "My landlord kept my security deposit after I moved.";
  const input = page.getByTestId("triage-input");
  await expect(input).toBeEnabled({ timeout: 20_000 });
  await input.fill(issue);
  await page.getByTestId("triage-continue").click();
  await expect(page.getByTestId("legal-question")).toHaveValue(issue);
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.goto("/notice-analyzer");
  await page.getByTestId("open-document-scanner").click();
  await expect(page.getByTestId("document-scanner-dialog")).toBeVisible();
  await expect(page.getByTestId("cart-button")).toHaveCount(0);
  expect(commerceRequests).toEqual([]);
});

test("the app-owned catalog stays readable and has no purchase controls without Shopify", async ({ page }) => {
  const commerceRequests = await denyShopify(page);
  await page.goto("/shop");
  await expect(page.locator("[data-shop-unavailable]")).toContainText("No products available to buy");
  const previews = page.getByTestId("notice-offer-preview");
  await expect(previews.getByRole("heading")).toHaveText(["Notice Deep Dive", "Notice Premium"]);
  await expect(previews.nth(0)).toContainText("$29 planned");
  await expect(previews.nth(1)).toContainText("$49 planned");
  await expect(page.getByText(/Notice Snapshot is retired from new sales/)).toBeVisible();
  for (const section of ["notice-offer-previews", "prepared-resource-previews"]) {
    await expect(page.getByTestId(section)).toContainText("Not for sale");
    await expect(page.getByTestId(section).getByRole("button")).toHaveCount(0);
  }
  await expect(page.getByTestId("prepared-resource-preview")).toHaveCount(4);
  await expect(page.getByTestId("cart-button")).toHaveCount(0);
  expect(commerceRequests).toEqual([]);
});

test("local catalog categories narrow the previews and area searches do not invent offers", async ({ page }) => {
  const commerceRequests = await denyShopify(page);
  await page.goto("/shop");
  await page.getByRole("navigation", { name: "Store categories" }).getByRole("link", { name: "Courses" }).click();
  await expect(page.getByTestId("prepared-resource-preview").getByRole("heading")).toHaveText(["Notice Basics Course"]);
  await expect(page.getByTestId("notice-offer-preview")).toHaveCount(0);
  await page.goto("/shop?category=courses&area=housing");
  await expect(page.locator("[data-shop-unavailable]")).toBeVisible();
  await expect(page.getByTestId("prepared-resource-preview")).toHaveCount(0);
  await expect(page.getByTestId("notice-offer-preview")).toHaveCount(0);
  expect(commerceRequests).toEqual([]);
});
