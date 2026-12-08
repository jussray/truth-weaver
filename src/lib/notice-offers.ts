/** Founder-approved commercial proposal. These definitions are NOT purchase entitlements. */
export const NOTICE_OFFERS = {
  snapshot: {
    sku: "TW-SNAPSHOT-ONE",
    priceUsd: 10,
    label: "Notice Snapshot",
    description: "The quick report the Notice Analyzer builds from the paper you upload — what it says in plain words, its dates and demands, and your next steps.",
    delivery: "report_download",
    readyForSale: false,
    blockers: ["report-export", "shopify-paid-order-proof", "verified-delivery"],
  },
  deepDive: {
    sku: "TW-DEEPDIVE-ONE",
    priceUsd: 29,
    label: "Notice Deep Dive",
    description: "The deep report the Notice Analyzer builds from the paper you upload — every line explained in plain words, follow-up questions, a checked source trail, and your next steps.",
    delivery: "interactive_access",
    readyForSale: false,
    blockers: ["paid-entitlement", "bounded-followups", "verified-source-retrieval", "verified-delivery"],
  },
  premium: {
    sku: "TW-PREMIUM-ONE",
    priceUsd: 49,
    label: "Notice Premium",
    description: "The deepest report the Notice Analyzer builds from the paper you upload — your paper explained in plain words across multiple rounds, with issue and jurisdiction mapping, and next steps that update as facts come in.",
    delivery: "interactive_access_and_report",
    readyForSale: false,
    blockers: ["paid-entitlement", "multi-round-limits", "report-export", "source-provenance", "verified-delivery"],
  },
} as const;

export type NoticeOffer = keyof typeof NOTICE_OFFERS;

export function canFulfillNoticeOffer(
  offer: NoticeOffer,
  passedGates: readonly string[],
): boolean {
  const required = NOTICE_OFFERS[offer].blockers;
  return required.every((gate) => passedGates.includes(gate));
}

/** Do not equate test gate completion with paid production readiness. */
export function isNoticeOfferSellable(
  offer: NoticeOffer,
  passedGates: readonly string[],
): boolean {
  return NOTICE_OFFERS[offer].readyForSale && canFulfillNoticeOffer(offer, passedGates);
}
