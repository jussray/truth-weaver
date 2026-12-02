/**
 * Server-only readiness evaluator for Truth Weaver paid reports.
 * Checks Shopify credentials, JussPay Stripe bindings, and Supabase migrations
 * without ever serializing or exposing secret values.
 */

import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { SNAPSHOT_REPORT_BUCKET } from "@/lib/commerce/snapshot-report-access";
import { REPORT_OFFERS } from "@/lib/commerce/report-catalog";
import { JUSSPAY_STRIPE_ACCOUNT } from "@/lib/commerce/jusspay-stripe.server";

export type ReadinessItem = {
  name: string;
  status: "configured" | "missing" | "unverified";
  detail: string;
};

export type PaidReportReadiness = {
  evaluatedAt: string;
  isReady: boolean;
  launchHoldReason: string | null;
  shopify: {
    clientIdConfigured: boolean;
    clientSecretConfigured: boolean;
    webhookSecretConfigured: boolean;
    adminDomainConfigured: boolean;
    status: "configured" | "incomplete" | "missing";
  };
  stripe: {
    account: string;
    secretKeyConfigured: boolean;
    webhookSecretConfigured: boolean;
    status: "configured" | "incomplete" | "missing";
  };
  supabase: {
    savedAnalysesTable: boolean;
    purchaseClaimsTable: boolean;
    orderReportsTable: boolean;
    privateReportBucket: boolean;
    status: "configured" | "incomplete" | "missing";
  };
  catalog: {
    totalOffers: number;
    offers: Array<{
      key: string;
      sku: string;
      label: string;
      priceUsd: number;
      variantPinned: boolean;
      deliverableReady: boolean;
      blockers: string[];
    }>;
  };
};

/**
 * The named preconditions an offer's deliverable readiness is computed from.
 * Shared preconditions are probed once per evaluation; `offer-variant-pinned`
 * is per offer. Stripe is deliberately absent: it is reported but does not
 * gate this catalog's Shopify-proof-based delivery path.
 */
export type OfferReadinessPreconditions = {
  shopifyClientId: boolean;
  shopifyClientSecret: boolean;
  shopifyWebhookSecret: boolean;
  shopifyStoreDomain: boolean;
  savedAnalysesTable: boolean;
  purchaseClaimsTable: boolean;
  orderReportsTable: boolean;
  privateReportBucket: boolean;
};

export type OfferReadiness = {
  deliverableReady: boolean;
  blockers: string[];
};

/**
 * Single derivation site for per-offer deliverable readiness. Fail closed:
 * every failed precondition is named in `blockers`; readiness is true only
 * when no precondition fails.
 */
export function computeOfferReadiness(
  pre: OfferReadinessPreconditions,
  offer: { variantGid: string | null },
): OfferReadiness {
  const checks: ReadonlyArray<readonly [string, boolean]> = [
    ["shopify-client-id", pre.shopifyClientId],
    ["shopify-client-secret", pre.shopifyClientSecret],
    ["shopify-webhook-secret", pre.shopifyWebhookSecret],
    ["shopify-store-domain", pre.shopifyStoreDomain],
    ["saved-analyses-table", pre.savedAnalysesTable],
    ["purchase-claims-table", pre.purchaseClaimsTable],
    ["order-reports-table", pre.orderReportsTable],
    ["private-report-bucket", pre.privateReportBucket],
    ["offer-variant-pinned", offer.variantGid !== null],
  ];
  const blockers = checks.filter(([, passed]) => !passed).map(([name]) => name);
  return { deliverableReady: blockers.length === 0, blockers };
}

/** Failed database probes do not prove a table is readable. */
export function readinessTableProbeSucceeded(error: { code?: string } | null): boolean {
  return error === null;
}

/** Check only the exact storage bucket used by the paid report path. */
export function hasPrivateReportStorage(
  bucket: { id: string; public: boolean } | null | undefined,
): boolean {
  return bucket?.id === SNAPSHOT_REPORT_BUCKET && bucket.public === false;
}

export async function getPaidReportReadiness(): Promise<PaidReportReadiness> {
  const shopifyClientId = Boolean(process.env["SHOPIFY_CLIENT_ID"]?.trim());
  const shopifyClientSecret = Boolean(process.env["SHOPIFY_CLIENT_SECRET"]?.trim());
  const shopifyWebhookSecret = Boolean(process.env["SHOPIFY_WEBHOOK_SECRET"]?.trim());
  const shopifyDomain = Boolean(process.env["SHOPIFY_STORE_DOMAIN"]?.trim());

  const shopifyStatus =
    shopifyClientId && shopifyClientSecret && shopifyWebhookSecret && shopifyDomain
      ? "configured"
      : shopifyClientId || shopifyClientSecret || shopifyWebhookSecret || shopifyDomain
        ? "incomplete"
        : "missing";

  const stripeSecretKey = Boolean(process.env["STRIPE_SECRET_KEY"]?.startsWith("sk_"));
  const stripeWebhookSecret = Boolean(process.env["STRIPE_WEBHOOK_SECRET"]?.startsWith("whsec_"));

  const stripeStatus =
    stripeSecretKey && stripeWebhookSecret
      ? "configured"
      : stripeSecretKey || stripeWebhookSecret
        ? "incomplete"
        : "missing";

  // Check Supabase tables and private storage bucket
  let savedAnalysesOk = false;
  let purchaseClaimsOk = false;
  let orderReportsOk = false;
  let privateBucketOk = false;

  try {
    const { error: e1 } = await supabaseAdmin.from("tw_saved_analyses").select("id").limit(1);
    savedAnalysesOk = readinessTableProbeSucceeded(e1);
  } catch {
    savedAnalysesOk = false;
  }

  try {
    const { error: e2 } = await supabaseAdmin.from("tw_purchase_claims").select("nonce").limit(1);
    purchaseClaimsOk = readinessTableProbeSucceeded(e2);
  } catch {
    purchaseClaimsOk = false;
  }

  try {
    const { error: e3 } = await supabaseAdmin.from("tw_order_reports").select("order_gid").limit(1);
    orderReportsOk = readinessTableProbeSucceeded(e3);
  } catch {
    orderReportsOk = false;
  }

  try {
    const { data: bucket, error } = await supabaseAdmin.storage.getBucket(SNAPSHOT_REPORT_BUCKET);
    privateBucketOk = !error && hasPrivateReportStorage(bucket);
  } catch {
    privateBucketOk = false;
  }

  const supabaseStatus =
    savedAnalysesOk && purchaseClaimsOk && orderReportsOk && privateBucketOk
      ? "configured"
      : savedAnalysesOk || purchaseClaimsOk || orderReportsOk || privateBucketOk
        ? "incomplete"
        : "missing";

  const preconditions: OfferReadinessPreconditions = {
    shopifyClientId,
    shopifyClientSecret,
    shopifyWebhookSecret,
    shopifyStoreDomain: shopifyDomain,
    savedAnalysesTable: savedAnalysesOk,
    purchaseClaimsTable: purchaseClaimsOk,
    orderReportsTable: orderReportsOk,
    privateReportBucket: privateBucketOk,
  };

  const offers = Object.values(REPORT_OFFERS).map((offer) => {
    const { deliverableReady, blockers } = computeOfferReadiness(preconditions, offer);
    return {
      key: offer.key,
      sku: offer.sku,
      label: offer.label,
      priceUsd: offer.priceUsd,
      variantPinned: offer.variantGid !== null,
      deliverableReady,
      blockers,
    };
  });

  const isReady =
    shopifyStatus === "configured" &&
    supabaseStatus === "configured";

  const failingPreconditions = [...new Set(offers.flatMap((offer) => offer.blockers))];

  const launchHoldReason = failingPreconditions.length > 0
    ? `Launch hold active: unmet preconditions — ${failingPreconditions.join(", ")}.`
    : null;

  return {
    evaluatedAt: new Date().toISOString(),
    isReady,
    launchHoldReason,
    shopify: {
      clientIdConfigured: shopifyClientId,
      clientSecretConfigured: shopifyClientSecret,
      webhookSecretConfigured: shopifyWebhookSecret,
      adminDomainConfigured: shopifyDomain,
      status: shopifyStatus,
    },
    stripe: {
      account: JUSSPAY_STRIPE_ACCOUNT,
      secretKeyConfigured: stripeSecretKey,
      webhookSecretConfigured: stripeWebhookSecret,
      status: stripeStatus,
    },
    supabase: {
      savedAnalysesTable: savedAnalysesOk,
      purchaseClaimsTable: purchaseClaimsOk,
      orderReportsTable: orderReportsOk,
      privateReportBucket: privateBucketOk,
      status: supabaseStatus,
    },
    catalog: {
      totalOffers: offers.length,
      offers,
    },
  };
}
