import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  cleanPremiumContextNote,
  decidePremiumAccess,
  premiumRoundsRemaining,
  PREMIUM_MAX_ROUNDS,
  type PremiumEntitlement,
} from "./premium-entitlement";
import type { PaymentProofDecision } from "./shopify-order-proof";
import type { CustomerBinding } from "./snapshot-entitlement";

const owner = "123e4567-e89b-42d3-a456-426614174000";
const another = "123e4567-e89b-42d3-a456-426614174001";
const order = "gid://shopify/Order/123";
const customer = "gid://shopify/Customer/900";
const now = new Date("2026-12-02T14:00:00Z");

const binding: CustomerBinding = {
  authUserId: owner,
  shopifyCustomerId: customer,
  verifiedAt: "2026-12-02T13:00:00Z",
};
const proof: PaymentProofDecision = {
  granted: true,
  orderId: order,
  offer: "premium",
  variantId: "gid://shopify/ProductVariant/68177215881437",
};
const entitlement: PremiumEntitlement = {
  authUserId: owner,
  orderId: order,
  offer: "premium",
  grantedAt: "2026-12-02T13:00:00Z",
  revokedAt: null,
  expiresAt: null,
};

describe("Premium entitlement decision", () => {
  it("allows only the bound owner with fresh Premium proof and a live grant", () => {
    expect(decidePremiumAccess({ authUserId: owner, binding, proof, entitlement, now }))
      .toEqual({ access: true, orderId: order, authority: "non-authorizing" });
  });

  it("denies without authentication or a matching binding", () => {
    expect(decidePremiumAccess({ authUserId: null, binding, proof, entitlement, now }))
      .toEqual({ access: false, reason: "not_authenticated" });
    expect(decidePremiumAccess({ authUserId: "not-a-uuid", binding, proof, entitlement, now }))
      .toEqual({ access: false, reason: "not_authenticated" });
    expect(decidePremiumAccess({ authUserId: owner, binding: null, proof, entitlement, now }))
      .toEqual({ access: false, reason: "customer_not_bound" });
    expect(decidePremiumAccess({
      authUserId: owner, binding: { ...binding, authUserId: another }, proof, entitlement, now,
    })).toEqual({ access: false, reason: "customer_not_bound" });
  });

  it("denies when payment is not proven for the Premium offer", () => {
    expect(decidePremiumAccess({ authUserId: owner, binding, proof: null, entitlement, now }))
      .toEqual({ access: false, reason: "payment_not_proven" });
    expect(decidePremiumAccess({
      authUserId: owner, binding,
      proof: { granted: false, reason: "order_not_paid" }, entitlement, now,
    })).toEqual({ access: false, reason: "payment_not_proven" });
    // A Deep Dive or Snapshot proof must never unlock a Premium.
    expect(decidePremiumAccess({
      authUserId: owner, binding,
      proof: { granted: true, orderId: order, offer: "deepDive", variantId: "gid://shopify/ProductVariant/68177215324381" },
      entitlement, now,
    })).toEqual({ access: false, reason: "payment_not_proven" });
    expect(decidePremiumAccess({
      authUserId: owner, binding,
      proof: { granted: true, orderId: order, offer: "snapshot", variantId: "gid://shopify/ProductVariant/68176830562525" },
      entitlement, now,
    })).toEqual({ access: false, reason: "payment_not_proven" });
  });

  it("denies missing, mismatched, revoked and expired grants", () => {
    expect(decidePremiumAccess({ authUserId: owner, binding, proof, entitlement: null, now }))
      .toEqual({ access: false, reason: "no_entitlement" });
    expect(decidePremiumAccess({
      authUserId: owner, binding, proof, entitlement: { ...entitlement, authUserId: another }, now,
    })).toEqual({ access: false, reason: "entitlement_mismatch" });
    expect(decidePremiumAccess({
      authUserId: owner, binding, proof,
      entitlement: { ...entitlement, orderId: "gid://shopify/Order/999" }, now,
    })).toEqual({ access: false, reason: "entitlement_mismatch" });
    expect(decidePremiumAccess({
      authUserId: owner, binding, proof,
      entitlement: { ...entitlement, revokedAt: "2026-12-02T13:30:00Z" }, now,
    })).toEqual({ access: false, reason: "revoked" });
    expect(decidePremiumAccess({
      authUserId: owner, binding, proof,
      entitlement: { ...entitlement, expiresAt: "2026-12-02T13:59:00Z" }, now,
    })).toEqual({ access: false, reason: "expired" });
    expect(decidePremiumAccess({
      authUserId: owner, binding, proof,
      entitlement: { ...entitlement, expiresAt: "not-a-date" }, now,
    })).toEqual({ access: false, reason: "expired" });
  });

  it("counts remaining rounds from durable claimed slots only", () => {
    expect(PREMIUM_MAX_ROUNDS).toBe(3);
    expect(premiumRoundsRemaining(0)).toBe(3);
    expect(premiumRoundsRemaining(1)).toBe(2);
    expect(premiumRoundsRemaining(3)).toBe(0);
    expect(premiumRoundsRemaining(9)).toBe(0);
    expect(premiumRoundsRemaining(-1)).toBe(0);
    expect(premiumRoundsRemaining(1.5)).toBe(0);
  });

  it("cleans context notes and rejects unusable ones", () => {
    expect(cleanPremiumContextNote("  A second letter arrived. ")).toBe("A second letter arrived.");
    expect(cleanPremiumContextNote("")).toBeNull();
    expect(cleanPremiumContextNote("   ")).toBeNull();
    expect(cleanPremiumContextNote(null)).toBeNull();
    expect(cleanPremiumContextNote(undefined)).toBeNull();
    expect(cleanPremiumContextNote("x".repeat(1001))).toBeNull();
  });
});

describe("Premium delivery migration trust boundary", () => {
  const sql = readFileSync(
    resolve(process.cwd(), "supabase/migrations/20261202110000_tw_premium_delivery.sql"),
    "utf8",
  );

  it("pins the Premium variant and offer on the entitlement table", () => {
    expect(sql).toContain("variant_gid = 'gid://shopify/ProductVariant/68177215881437'");
    expect(sql).toContain("offer = 'premium'");
    expect(sql).toContain("REFERENCES public.tw_shopify_customer_bindings(auth_user_id)");
  });

  it("enables RLS everywhere and keeps client writes out", () => {
    for (const table of [
      "tw_premium_entitlements",
      "tw_premium_round_reservations",
      "tw_premium_rounds",
      "tw_premium_provenance",
      "tw_premium_report_locations",
    ]) {
      expect(sql).toContain(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY`);
      expect(sql).toContain(`REVOKE ALL ON public.${table} FROM PUBLIC, anon, authenticated`);
      expect(sql).toContain(`GRANT ALL ON public.${table} TO service_role`);
    }
    expect(sql).toContain("GRANT SELECT ON public.tw_premium_entitlements TO authenticated");
    expect(sql).not.toMatch(/GRANT (INSERT|UPDATE|DELETE|ALL) ON public\.tw_premium_\w+ TO authenticated/);
  });

  it("enforces the round bound in the schema and the atomic claim RPC", () => {
    expect(sql).toContain("round BETWEEN 1 AND 3");
    expect(sql).toContain("tw_claim_premium_round");
    expect(sql).toContain("FOR UPDATE");
    expect(sql).toContain("GRANT EXECUTE ON FUNCTION public.tw_claim_premium_round(uuid, text) TO service_role");
    expect(sql).toContain("REVOKE ALL ON FUNCTION public.tw_claim_premium_round(uuid, text) FROM PUBLIC, anon, authenticated");
  });

  it("keeps the provenance trail append-only in the schema", () => {
    expect(sql).toContain("GENERATED ALWAYS AS IDENTITY");
    expect(sql).toContain("kind IN ('round_input', 'round_output')");
    expect(sql).toContain("BEFORE UPDATE OR DELETE ON public.tw_premium_provenance");
    expect(sql).toContain("tw_premium_provenance_append_only");
    expect(sql).not.toContain("CREATE POLICY tw_premium_write_own_provenance");
  });

  it("keeps report locations private and text-only", () => {
    expect(sql).toContain("media_type = 'text/plain;charset=utf-8'");
    expect(sql).toContain("scope IN ('round', 'consolidated')");
    expect(sql).not.toContain("CREATE POLICY tw_premium_read_own_locations");
  });
});
