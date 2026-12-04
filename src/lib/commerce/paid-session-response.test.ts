import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { verifyDeepDiveSessionAccess } from "./deep-dive-session";
import { verifyPremiumSessionAccess } from "./premium-session";

describe("paid session HTTP privacy wiring (source contract)", () => {
  for (const product of ["deep-dive", "premium"]) {
    it(product + " sets the HTTP header before authentication in all six handlers", () => {
      const source = readFileSync(new URL("./" + product + ".functions.ts", import.meta.url), "utf8");
      const handlers = source.split(".handler(async ").slice(1);
      expect(handlers).toHaveLength(6);
      for (const handler of handlers) {
        expect(handler).toMatch(/^\((?:\{ data \})?\) => \{\s*setResponseHeader\("Cache-Control", "no-store"\);\s*const token = bearerToken\(\);/);
      }
    });
  }
});

const user = "123e4567-e89b-42d3-a456-426614174000";
const order = "gid://shopify/Order/123";
const customer = "gid://shopify/Customer/900";
const now = new Date("2026-12-02T14:00:00Z");
const binding = { authUserId: user, shopifyCustomerId: customer, verificationMethod: "verified_customer_account", verifiedAt: now.toISOString() };

describe("private session read authorization", () => {
  it("Deep Dive requires fresh proof, rejects revoked access and accepts a valid owned purchase", async () => {
    const entitlement = { authUserId: user, orderId: order, offer: "deepDive" as const, grantedAt: now.toISOString(), revokedAt: null, expiresAt: null };
    const ports = {
      authenticate: vi.fn(async () => user),
      binding: vi.fn(async () => binding),
      entitlement: vi.fn(async () => entitlement),
      verifyPayment: vi.fn(async () => ({ granted: true as const, orderId: order, offer: "deepDive" as const, variantId: "gid://shopify/ProductVariant/68177215324381" })),
    };
    expect(await verifyDeepDiveSessionAccess("token", order, { ...ports, verifyPayment: async () => ({ granted: false, reason: "order_not_paid" }) }, now)).toBeNull();
    expect(await verifyDeepDiveSessionAccess("token", order, { ...ports, entitlement: async () => ({ ...entitlement, revokedAt: now.toISOString() }) }, now)).toBeNull();
    expect(await verifyDeepDiveSessionAccess("token", order, ports, now)).toMatchObject({ userId: user });
    expect(ports.verifyPayment).toHaveBeenCalledWith(order, customer);
  });

  it("Premium requires fresh proof, rejects expired access and accepts a valid owned purchase", async () => {
    const entitlement = { authUserId: user, orderId: order, offer: "premium" as const, grantedAt: now.toISOString(), revokedAt: null, expiresAt: null };
    const ports = {
      authenticate: vi.fn(async () => user),
      binding: vi.fn(async () => binding),
      entitlement: vi.fn(async () => entitlement),
      verifyPayment: vi.fn(async () => ({ granted: true as const, orderId: order, offer: "premium" as const, variantId: "gid://shopify/ProductVariant/68177215881437" })),
    };
    expect(await verifyPremiumSessionAccess("token", order, { ...ports, verifyPayment: async () => ({ granted: false, reason: "order_not_paid" }) }, now)).toBeNull();
    expect(await verifyPremiumSessionAccess("token", order, { ...ports, entitlement: async () => ({ ...entitlement, expiresAt: now.toISOString() }) }, now)).toBeNull();
    expect(await verifyPremiumSessionAccess("token", order, ports, now)).toMatchObject({ userId: user });
    expect(ports.verifyPayment).toHaveBeenCalledWith(order, customer);
  });
});
