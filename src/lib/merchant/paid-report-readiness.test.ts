import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ from: vi.fn(), getBucket: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: db.from, storage: { getBucket: db.getBucket } },
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

import { REPORT_OFFERS } from "@/lib/commerce/report-catalog";
import {
  computeOfferReadiness,
  getPaidReportReadiness,
  type OfferReadinessPreconditions,
} from "./paid-report-readiness.server";

const ALL_MET: OfferReadinessPreconditions = {
  shopifyClientId: true,
  shopifyClientSecret: true,
  shopifyWebhookSecret: true,
  shopifyStoreDomain: true,
  savedAnalysesTable: true,
  purchaseClaimsTable: true,
  orderReportsTable: true,
  privateReportBucket: true,
};

const SHARED_PRECONDITIONS: ReadonlyArray<readonly [keyof OfferReadinessPreconditions, string]> = [
  ["shopifyClientId", "shopify-client-id"],
  ["shopifyClientSecret", "shopify-client-secret"],
  ["shopifyWebhookSecret", "shopify-webhook-secret"],
  ["shopifyStoreDomain", "shopify-store-domain"],
  ["savedAnalysesTable", "saved-analyses-table"],
  ["purchaseClaimsTable", "purchase-claims-table"],
  ["orderReportsTable", "order-reports-table"],
  ["privateReportBucket", "private-report-bucket"],
];

describe("computeOfferReadiness", () => {
  it("marks every catalog offer ready when all preconditions are met", () => {
    for (const offer of Object.values(REPORT_OFFERS)) {
      expect(computeOfferReadiness(ALL_MET, offer)).toEqual({ deliverableReady: true, blockers: [] });
    }
  });

  it.each(SHARED_PRECONDITIONS)(
    "fails closed naming only %s when that single precondition fails",
    (field, blockerName) => {
      const pre = { ...ALL_MET, [field]: false };
      const result = computeOfferReadiness(pre, REPORT_OFFERS.snapshot);
      expect(result.deliverableReady).toBe(false);
      expect(result.blockers).toEqual([blockerName]);
    },
  );

  it("fails closed naming offer-variant-pinned when the variant is unpinned", () => {
    const result = computeOfferReadiness(ALL_MET, { variantGid: null });
    expect(result.deliverableReady).toBe(false);
    expect(result.blockers).toEqual(["offer-variant-pinned"]);
  });

  it("names every failing precondition, never a bare false", () => {
    const result = computeOfferReadiness(
      { ...ALL_MET, shopifyClientSecret: false, orderReportsTable: false },
      { variantGid: null },
    );
    expect(result.deliverableReady).toBe(false);
    expect(result.blockers).toEqual(["shopify-client-secret", "order-reports-table", "offer-variant-pinned"]);
  });

  it("has no aggregate override: near-complete preconditions still fail on the one miss", () => {
    // Seven of eight shared preconditions true would look "configured" as an
    // aggregate; the per-offer computation must still follow the single miss.
    const result = computeOfferReadiness({ ...ALL_MET, privateReportBucket: false }, REPORT_OFFERS.bundle);
    expect(result.deliverableReady).toBe(false);
    expect(result.blockers).toEqual(["private-report-bucket"]);
  });
});

describe("readiness module derivation site", () => {
  const source = readFileSync(new URL("./paid-report-readiness.server.ts", import.meta.url), "utf8");

  it("contains no hardcoded deliverableReady literal", () => {
    expect(source).not.toMatch(/deliverableReady:\s*(true|false)\b/);
  });

  it("derives catalog readiness only through computeOfferReadiness", () => {
    expect(source).toContain("computeOfferReadiness(preconditions, offer)");
  });
});

describe("getPaidReportReadiness computed catalog", () => {
  function stubShopifyEnv() {
    vi.stubEnv("SHOPIFY_CLIENT_ID", "readiness-test-client-id");
    vi.stubEnv("SHOPIFY_CLIENT_SECRET", "readiness-test-client-secret");
    vi.stubEnv("SHOPIFY_WEBHOOK_SECRET", "readiness-test-webhook-secret");
    vi.stubEnv("SHOPIFY_STORE_DOMAIN", "readiness-test.myshopify.com");
  }

  function stubSupabaseSuccess() {
    db.from.mockReturnValue({ select: () => ({ limit: async () => ({ error: null }) }) });
    db.getBucket.mockResolvedValue({ data: { id: "tw-snapshot-reports", public: false }, error: null });
  }

  it("marks all offers deliverableReady with empty blockers when every precondition passes", async () => {
    stubShopifyEnv();
    stubSupabaseSuccess();
    const readiness = await getPaidReportReadiness();
    expect(readiness.isReady).toBe(true);
    expect(readiness.launchHoldReason).toBeNull();
    expect(readiness.catalog.offers).toHaveLength(5);
    for (const offer of readiness.catalog.offers) {
      expect(offer.deliverableReady).toBe(true);
      expect(offer.blockers).toEqual([]);
    }
  });

  it("names the single failing table probe on every offer and in the hold reason", async () => {
    stubShopifyEnv();
    db.from.mockImplementation((table: string) => ({
      select: () => ({
        limit: async () => ({ error: table === "tw_order_reports" ? { code: "42P01" } : null }),
      }),
    }));
    db.getBucket.mockResolvedValue({ data: { id: "tw-snapshot-reports", public: false }, error: null });
    const readiness = await getPaidReportReadiness();
    expect(readiness.isReady).toBe(false);
    for (const offer of readiness.catalog.offers) {
      expect(offer.deliverableReady).toBe(false);
      expect(offer.blockers).toEqual(["order-reports-table"]);
    }
    expect(readiness.launchHoldReason).toContain("order-reports-table");
  });

  it("names missing Shopify env preconditions instead of a generic hold", async () => {
    vi.stubEnv("SHOPIFY_CLIENT_ID", "");
    vi.stubEnv("SHOPIFY_CLIENT_SECRET", "");
    vi.stubEnv("SHOPIFY_WEBHOOK_SECRET", "");
    vi.stubEnv("SHOPIFY_STORE_DOMAIN", "");
    stubSupabaseSuccess();
    const readiness = await getPaidReportReadiness();
    expect(readiness.isReady).toBe(false);
    for (const offer of readiness.catalog.offers) {
      expect(offer.deliverableReady).toBe(false);
      expect(offer.blockers).toEqual([
        "shopify-client-id",
        "shopify-client-secret",
        "shopify-webhook-secret",
        "shopify-store-domain",
      ]);
    }
    expect(readiness.launchHoldReason).toContain("shopify-client-id");
    expect(readiness.launchHoldReason).not.toContain("must be verified before releasing");
  });
});
