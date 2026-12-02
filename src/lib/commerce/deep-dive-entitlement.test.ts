import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  decideDeepDiveAccess,
  deepDiveFollowUpsRemaining,
  DEEP_DIVE_MAX_FOLLOWUPS,
  type DeepDiveEntitlement,
} from "./deep-dive-entitlement";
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
  offer: "deepDive",
  variantId: "gid://shopify/ProductVariant/68177215324381",
};
const entitlement: DeepDiveEntitlement = {
  authUserId: owner,
  orderId: order,
  offer: "deepDive",
  grantedAt: "2026-12-02T13:00:00Z",
  revokedAt: null,
  expiresAt: null,
};

describe("Deep Dive entitlement decision", () => {
  it("allows only the bound owner with fresh Deep Dive proof and a live grant", () => {
    expect(decideDeepDiveAccess({ authUserId: owner, binding, proof, entitlement, now }))
      .toEqual({ access: true, orderId: order, authority: "non-authorizing" });
  });

  it("denies without authentication or a matching binding", () => {
    expect(decideDeepDiveAccess({ authUserId: null, binding, proof, entitlement, now }))
      .toEqual({ access: false, reason: "not_authenticated" });
    expect(decideDeepDiveAccess({ authUserId: "not-a-uuid", binding, proof, entitlement, now }))
      .toEqual({ access: false, reason: "not_authenticated" });
    expect(decideDeepDiveAccess({ authUserId: owner, binding: null, proof, entitlement, now }))
      .toEqual({ access: false, reason: "customer_not_bound" });
    expect(decideDeepDiveAccess({
      authUserId: owner, binding: { ...binding, authUserId: another }, proof, entitlement, now,
    })).toEqual({ access: false, reason: "customer_not_bound" });
  });

  it("denies when payment is not proven for the Deep Dive offer", () => {
    expect(decideDeepDiveAccess({ authUserId: owner, binding, proof: null, entitlement, now }))
      .toEqual({ access: false, reason: "payment_not_proven" });
    expect(decideDeepDiveAccess({
      authUserId: owner, binding,
      proof: { granted: false, reason: "order_not_paid" }, entitlement, now,
    })).toEqual({ access: false, reason: "payment_not_proven" });
    // A Snapshot proof must never unlock a Deep Dive.
    expect(decideDeepDiveAccess({
      authUserId: owner, binding,
      proof: { granted: true, orderId: order, offer: "snapshot", variantId: "gid://shopify/ProductVariant/68176830562525" },
      entitlement, now,
    })).toEqual({ access: false, reason: "payment_not_proven" });
  });

  it("denies missing, mismatched, revoked and expired grants", () => {
    expect(decideDeepDiveAccess({ authUserId: owner, binding, proof, entitlement: null, now }))
      .toEqual({ access: false, reason: "no_entitlement" });
    expect(decideDeepDiveAccess({
      authUserId: owner, binding, proof, entitlement: { ...entitlement, authUserId: another }, now,
    })).toEqual({ access: false, reason: "entitlement_mismatch" });
    expect(decideDeepDiveAccess({
      authUserId: owner, binding, proof,
      entitlement: { ...entitlement, orderId: "gid://shopify/Order/999" }, now,
    })).toEqual({ access: false, reason: "entitlement_mismatch" });
    expect(decideDeepDiveAccess({
      authUserId: owner, binding, proof,
      entitlement: { ...entitlement, revokedAt: "2026-12-02T13:30:00Z" }, now,
    })).toEqual({ access: false, reason: "revoked" });
    expect(decideDeepDiveAccess({
      authUserId: owner, binding, proof,
      entitlement: { ...entitlement, expiresAt: "2026-12-02T13:59:00Z" }, now,
    })).toEqual({ access: false, reason: "expired" });
    expect(decideDeepDiveAccess({
      authUserId: owner, binding, proof,
      entitlement: { ...entitlement, expiresAt: "not-a-date" }, now,
    })).toEqual({ access: false, reason: "expired" });
  });

  it("counts remaining follow-ups from durable claimed slots only", () => {
    expect(DEEP_DIVE_MAX_FOLLOWUPS).toBe(5);
    expect(deepDiveFollowUpsRemaining(0)).toBe(5);
    expect(deepDiveFollowUpsRemaining(3)).toBe(2);
    expect(deepDiveFollowUpsRemaining(5)).toBe(0);
    expect(deepDiveFollowUpsRemaining(9)).toBe(0);
    expect(deepDiveFollowUpsRemaining(-1)).toBe(0);
    expect(deepDiveFollowUpsRemaining(1.5)).toBe(0);
  });
});

describe("Deep Dive delivery migration trust boundary", () => {
  const sql = readFileSync(
    resolve(process.cwd(), "supabase/migrations/20261202100000_tw_deep_dive_delivery.sql"),
    "utf8",
  );

  it("pins the Deep Dive variant and offer on the entitlement table", () => {
    expect(sql).toContain("variant_gid = 'gid://shopify/ProductVariant/68177215324381'");
    expect(sql).toContain("offer = 'deepDive'");
    expect(sql).toContain("REFERENCES public.tw_shopify_customer_bindings(auth_user_id)");
  });

  it("enables RLS everywhere and keeps client writes out", () => {
    for (const table of [
      "tw_deepdive_entitlements",
      "tw_deepdive_report_locations",
      "tw_deepdive_generation_reservations",
      "tw_deepdive_followup_reservations",
      "tw_deepdive_followups",
    ]) {
      expect(sql).toContain(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY`);
      expect(sql).toContain(`REVOKE ALL ON public.${table} FROM PUBLIC, anon, authenticated`);
      expect(sql).toContain(`GRANT ALL ON public.${table} TO service_role`);
    }
    expect(sql).toContain("GRANT SELECT ON public.tw_deepdive_entitlements TO authenticated");
    expect(sql).not.toMatch(/GRANT (INSERT|UPDATE|DELETE|ALL) ON public\.tw_deepdive_\w+ TO authenticated/);
  });

  it("enforces the session bound in the schema and the atomic claim RPC", () => {
    expect(sql).toContain("sequence BETWEEN 1 AND 5");
    expect(sql).toContain("tw_claim_deepdive_followup");
    expect(sql).toContain("FOR UPDATE");
    expect(sql).toContain("tw_reserve_deepdive_generation");
    expect(sql).toContain("GRANT EXECUTE ON FUNCTION public.tw_claim_deepdive_followup(uuid, text) TO service_role");
    expect(sql).toContain("REVOKE ALL ON FUNCTION public.tw_claim_deepdive_followup(uuid, text) FROM PUBLIC, anon, authenticated");
  });

  it("keeps report locations private and text-only", () => {
    expect(sql).toContain("media_type = 'text/plain;charset=utf-8'");
    expect(sql).not.toContain("CREATE POLICY tw_deepdive_read_own_locations");
  });
});
