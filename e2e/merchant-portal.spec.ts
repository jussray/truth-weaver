import { expect, test } from "@playwright/test";

// Signed-in runs need MERCHANT_SESSION_JSON + MERCHANT_STORAGE_KEY (a merchant's session).
const session = process.env["MERCHANT_SESSION_JSON"];
const storageKey = process.env["MERCHANT_STORAGE_KEY"];

test("signed-out visitors are sent to sign in", async ({ page }) => {
  await page.goto("/merchant/products");
  await expect(page).toHaveURL(/\/login\?redirect=%2Fmerchant%2Fproducts/);
});

const variantId = process.env["MERCHANT_LIVE_TEST_VARIANT_GID"];
test.describe("merchant price edit (explicit named variant only)", () => {
  test.skip(!session || !storageKey || !variantId || process.env["MERCHANT_ALLOW_PRICE_MUTATION"] !== "true",
    "Requires merchant session, exact variant GID and explicit mutation opt-in");

  test("verifies price readback and attempts restoration in finally", async ({ page }) => {
    if (!variantId || !/^gid:\/\/shopify\/ProductVariant\/[1-9][0-9]*$/.test(variantId)) {
      throw new Error("Invalid named variant GID");
    }
    await page.goto("/");
    await page.evaluate(([k, v]) => localStorage.setItem(k!, v!), [storageKey, session]);
    await page.goto("/merchant/products");
    await expect(page.getByRole("heading", { name: "Products" })).toBeVisible();
    const target = page.locator(`li[data-variant-id="${variantId}"]`);
    const input = target.getByLabel(/^Price for /);
    await expect(input).toBeVisible();
    const before = await input.inputValue();
    if (!/^\d+\.\d{2}$/.test(before) || Number(before) >= 10000) throw new Error("Unsafe test price");
    const next = (Number(before) + 0.01).toFixed(2);
    async function change(value: string) {
      await input.fill(value);
      await target.getByRole("button", { name: "Review change" }).click();
      const dialog = page.getByRole("dialog");
      const phrase = await dialog.locator("code").textContent();
      expect(phrase).toBe(`PRICE ${variantId!.split("/").pop()} ${value}`);
      await dialog.getByLabel("Confirmation phrase").fill(phrase!);
      await dialog.getByRole("button", { name: "Confirm change" }).click();
      await expect(page.getByTestId("price-notice")).toContainText("Shopify readback verified.");
    }
    const failures: unknown[] = [];
    try {
      await change(next);
      await page.reload();
      await expect(input).toHaveValue(next);
      await page.goto("/merchant/audit-log");
      const row = page.getByTestId("audit-rows").locator('li[data-outcome="succeeded"]').filter({ hasText: "variant_price" }).filter({ hasText: variantId });
      await expect(row.filter({ hasText: `Price readback ${next} USD` }).first()).toBeVisible();
    } catch (error) {
      failures.push(error);
    } finally {
      try {
        // Independently re-read; never overwrite an unexpected concurrent price.
        await page.goto("/merchant/products");
        await expect(input).toBeVisible();
        const actual = await input.inputValue();
        if (actual === next) {
          await change(before);
          await page.reload();
          await expect(input).toHaveValue(before);
        } else {
          expect(actual, "Unexpected price during cleanup; operator readback required.").toBe(before);
        }
      } catch (error) {
        failures.push(error);
      }
    }
    // Preserve both test and restoration failures without throwing from finally.
    if (failures.length) throw new AggregateError(failures, "Price test or restoration failed");
  });
});
