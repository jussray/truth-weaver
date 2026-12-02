import { describe, expect, it } from "vitest";
import { NOTICE_OFFERS, canFulfillNoticeOffer, isNoticeOfferSellable } from "./notice-offers";

describe("Truth Weaver notice offer launch contract", () => {
  it("records founder-approved USD prices and unique SKUs", () => {
    expect([NOTICE_OFFERS.snapshot.priceUsd, NOTICE_OFFERS.deepDive.priceUsd, NOTICE_OFFERS.premium.priceUsd]).toEqual([10, 29, 49]);
    expect(new Set(Object.values(NOTICE_OFFERS).map((o) => o.sku)).size).toBe(3);
  });

  it.each(["snapshot", "deepDive", "premium"] as const)(
    "%s is never silently available for purchase before a separate launch decision",
    (tier) => {
      const requirements = NOTICE_OFFERS[tier].blockers;
      expect(canFulfillNoticeOffer(tier, [])).toBe(false);
      expect(canFulfillNoticeOffer(tier, requirements)).toBe(true);
      expect(isNoticeOfferSellable(tier, requirements)).toBe(false);
    },
  );

  // Product-truth guard (founder ruling, 2026-12-02): Snapshot, Deep Dive and
  // Premium are the deep reports that come OUT of the Notice Analyzer flow —
  // upload a paper, get it explained in plain words, get next steps. They are
  // never standalone shelf products, so the public descriptions must carry the
  // tool flow and must never regress to downloadable-product framing.
  it.each(["snapshot", "deepDive", "premium"] as const)(
    "%s description frames the report as the tool's output, not a shelf product",
    (tier) => {
      const description = NOTICE_OFFERS[tier].description.toLowerCase();
      expect(description).toContain("paper you upload");
      expect(description).toContain("plain words");
      expect(description).toContain("next steps");
      expect(description).not.toContain("downloadable");
      expect(description).not.toContain("research packet");
      expect(description).not.toContain("interactive analysis");
    },
  );
});
