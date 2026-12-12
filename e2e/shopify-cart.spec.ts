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
  await expect(page.getByRole("button", { name: "Cart", exact: true })).toBeVisible();
  await page.getByTestId("open-document-scanner").click();
  await expect(page.getByTestId("document-scanner-dialog")).toBeVisible();
  expect(commerceRequests).toEqual([]);
});

test("published catalog failure preserves planned products and a usable empty cart", async ({ page }) => {
  await denyShopify(page);
  await page.goto("/shop");
  await expect(page.locator("[data-shop-unavailable]")).toContainText(/load the current catalog|No products available to buy/i);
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
  await page.getByRole("button", { name: "Cart", exact: true }).click();
  const cart = page.getByRole("dialog", { name: "Your cart" });
  await expect(cart).toContainText("Your cart is empty");
  await expect(cart.getByRole("button", { name: /checkout/i })).toHaveCount(0);
});

test("local catalog categories narrow the previews and area searches do not invent offers", async ({ page }) => {
  await denyShopify(page);
  await page.goto("/shop");
  await page.getByRole("navigation", { name: "Store categories" }).getByRole("link", { name: "Courses" }).click();
  await expect(page.getByTestId("prepared-resource-preview").getByRole("heading")).toHaveText(["Notice Basics Course"]);
  await expect(page.getByTestId("notice-offer-preview")).toHaveCount(0);
  await page.goto("/shop?category=courses&area=housing");
  await expect(page.locator("[data-shop-unavailable]")).toBeVisible();
  await expect(page.getByTestId("prepared-resource-preview")).toHaveCount(0);
  await expect(page.getByTestId("notice-offer-preview")).toHaveCount(0);
});

// Simulated Storefront API responses exercise the UI/cart integration without
// publishing a product, exposing buyer information, or attempting a payment.
const apiUrl =
  "https://fcr-truth-weaver-esimv-203acj81.myshopify.com/api/2026-10/graphql.json";
const checkoutUrl =
  "https://fcr-truth-weaver-esimv-203acj81.myshopify.com/checkouts/cn/fixture?key=test-only&locale=en";
const cartId = "gid://shopify/Cart/test-only?key=mock-secret";
const variantId = "gid://shopify/ProductVariant/test-only";
const item = {
  node: {
    id: "gid://shopify/Product/test-only",
    title: "Simulated Playwright Product (not for sale)",
    description: "Test fixture. No product is published or charged.",
    handle: "playwright-test-only",
    productType: "guides",
    tags: [],
    priceRange: { minVariantPrice: { amount: "15.00", currencyCode: "USD" } },
    images: { edges: [] },
    variants: {
      edges: [
        {
          node: {
            id: variantId,
            title: "Default Title",
            price: { amount: "15.00", currencyCode: "USD" },
            availableForSale: true,
            selectedOptions: [],
          },
        },
      ],
    },
    options: [],
  },
};
const cartLines = {
  edges: [
    {
      node: {
        id: "gid://shopify/CartLine/test-only",
        quantity: 1,
        merchandise: {
          id: variantId,
          price: { amount: "15.00", currencyCode: "USD" },
        },
      },
    },
  ],
};

async function mockShopify(page: Page, rejectCart = false, products = [item]) {
  await page.route(apiUrl, async (route) => {
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "POST, OPTIONS",
      "access-control-allow-headers": "content-type,x-shopify-storefront-access-token",
      "content-type": "application/json",
    };
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers });
      return;
    }
    const body = route.request().postDataJSON() as {
      query: string;
      variables?: Record<string, unknown>;
    };
    let data: unknown;
    if (body.query.includes("products(")) {
      data = { products: { edges: products } };
    } else if (body.query.includes("cartCreate(")) {
      data = {
        cartCreate: rejectCart
          ? { cart: null, userErrors: [{ field: ["input"], message: "Unavailable in test" }] }
          : {
              cart: {
                id: cartId,
                checkoutUrl,
                lines: { edges: [{ node: { id: cartLines.edges[0].node.id, merchandise: { id: variantId } } }] },
              },
              userErrors: [],
            },
      };
    } else if (body.query.includes("cart(id:")) {
      data = {
        cart: {
          id: cartId,
          totalQuantity: 1,
          checkoutUrl,
          lines: cartLines,
        },
      };
    } else {
      throw new Error("Unexpected mock Shopify operation: " + body.query.slice(0, 120));
    }
    await route.fulfill({ status: 200, headers, body: JSON.stringify({ data }) });
  });
}

test("a provider-confirmed product can be added without opening checkout", async ({ page }) => {
  await mockShopify(page);
  await page.goto("/shop");
  const product = page.locator("[data-product-card]");
  await expect(product).toHaveCount(1);
  await product.getByRole("button", { name: "Add to cart" }).click();
  const trigger = page.getByRole("button", { name: "Cart", exact: true });
  await expect(trigger).toContainText("1");
  await trigger.click();
  const cart = page.getByRole("dialog", { name: "Your cart" });
  await expect(cart).toContainText("Simulated Playwright Product");
  await expect(cart).toContainText("Checkout is not available yet");
  await expect(cart.getByRole("button", { name: /checkout/i })).toHaveCount(0);
  await expect(page).toHaveURL(/\/shop$/);
});

test("launch-held products are listed but cannot be added", async ({ page }) => {
  await mockShopify(page, false, [{ node: { ...item.node, tags: ["launch-hold"] } }]);
  await page.goto("/shop");
  const held = page.locator("[data-product-card]");
  await expect(held).toHaveCount(1);
  await expect(held.getByRole("button", { name: /not for sale/i })).toBeDisabled();
  await expect(held.getByRole("button", { name: "Add to cart" })).toHaveCount(0);
});
