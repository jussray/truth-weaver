import { pageHead } from "@/lib/seo";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { ProductCover } from "@/components/storefront/product-cover";
import { RelatedProducts } from "@/components/storefront/related-products";
import { SiteChrome } from "@/components/storefront/site-chrome";
import { fetchProductByHandle, formatPrice } from "@/lib/shopify";
import { isStorefrontVariantSellable } from "@/lib/commerce/storefront-launch-guard";

import { REPORT_OFFERS, publicReportPreview, type ReportOffer } from "@/lib/commerce/report-catalog";
import { NOTICE_OFFERS } from "@/lib/notice-offers";

type Preview = { label: string; description: string; priceUsd: number | null; retired?: true };
function fromResource(offer: ReportOffer): Preview {
  const { summary, priceUsd } = publicReportPreview(offer);
  return { label: offer.label, description: summary, priceUsd };
}

// Preserve existing links without querying or trusting any external publication.
const previews = new Map<string, Preview>([
  ["truth-weaver-notice-analyzer", { ...NOTICE_OFFERS.snapshot, retired: true }],
  ["truth-weaver-notice-deep-dive-interactive-analysis", NOTICE_OFFERS.deepDive],
  ["truth-weaver-notice-premium-research-packet", NOTICE_OFFERS.premium],
  ["truth-weaver-notice-response-guide", fromResource(REPORT_OFFERS.guide)],
  ["truth-weaver-notice-response-templates", fromResource(REPORT_OFFERS.templates)],
  ["truth-weaver-notice-basics-course", fromResource(REPORT_OFFERS.course)],
  ["truth-weaver-notice-complete-bundle", fromResource(REPORT_OFFERS.bundle)],
]);

export const Route = createFileRoute("/product/$handle")({
  head: () =>
    pageHead({ path: '/shop', title: 'Legal Tool | Truth Weaver Counsel', description: 'A legal guide, template or course from the Truth Weaver Counsel store.', noindex: true }),
  component: ProductPage,
});

function ProductPage() {
  const { handle } = Route.useParams();
  const preview = previews.get(handle);
  // The retired SKU always uses its local page, even if the external catalog still lists it.
  const q = useQuery({ enabled: !preview?.retired, retry: false, queryKey: ["product", handle], queryFn: () => fetchProductByHandle(handle) });
  const [variantIdx, setVariantIdx] = useState(0);

  const p = q.data?.node;
  const variant = p?.variants.edges[variantIdx]?.node;
  const held = !!variant && !isStorefrontVariantSellable(variant.id, p?.tags);
  const retiredSnapshot = preview?.retired || variant?.id === "gid://shopify/ProductVariant/68176830562525";

  return (
    <SiteChrome>
      <section className="mx-auto max-w-6xl px-5 py-14 sm:px-6">
        {q.isLoading && !preview ? (
          <p role="status" className="text-parchment/60">Loading product…</p>
        ) : !p && preview ? (
          <div className="grid gap-10 md:grid-cols-2">
            <div className="aspect-[4/3] w-full self-start overflow-hidden rounded-2xl border border-gold/20 bg-ink">
              <ProductCover title={preview.label} image={undefined} />
            </div>
            <div>
              <h1 className="font-serif text-4xl text-parchment">{preview.label}</h1>
              {preview.retired ? (
                <>
                  <p className="mt-3 text-2xl font-semibold text-gold-soft">Retired from new sales</p>
                  <p className="mt-4 text-sm text-parchment/75">The notice explainer and printable Counsel brief are free. Existing buyers retain their verified report access.</p>
                  <a href="/fulfillment" className="mt-4 inline-block text-gold underline">Orders and fulfillment</a>
                  <a href="/notice-analyzer" className="ml-4 inline-block text-gold underline">Explain a notice free</a>
                </>
              ) : (
                <>
                  <p className="mt-3 text-2xl font-semibold text-gold-soft">{preview.priceUsd === null ? "Not for sale" : `$${preview.priceUsd} planned · Not for sale`}</p>
                  <p className="mt-5 leading-7 text-parchment/75">{preview.description}</p>
                </>
              )}
              <p className="mt-6 text-xs leading-5 text-parchment/50">Educational tool, not legal advice. Governing law is the authority.</p>
            </div>
          </div>
        ) : q.isError ? (
          <>
            <h1 className="font-serif text-4xl text-parchment">Product is temporarily unavailable</h1>
            <p role="alert" className="mt-4 text-parchment/70">We couldn’t load this product right now. Try again or return to the shop.</p>
            <div className="mt-5 flex flex-wrap items-center gap-4">
              <button type="button" disabled={q.isFetching} onClick={() => void q.refetch()} className="rounded-full bg-gold px-5 py-2 text-sm font-bold text-ink disabled:opacity-60">
                {q.isFetching ? "Trying again…" : "Try again"}
              </button>
              <a href="/shop" className="text-gold underline">Back to shop</a>
            </div>
          </>
        ) : !p ? (
          <>
            <h1 className="font-serif text-4xl text-parchment">Product not found</h1>
            <p className="mt-4 text-parchment/70"><a href="/shop" className="text-gold underline">Back to shop</a></p>
          </>
        ) : (
          <div className="grid gap-10 md:grid-cols-2">
            <div className="aspect-[4/3] w-full self-start overflow-hidden rounded-2xl border border-gold/20 bg-ink">
              <ProductCover title={p.title} image={p.images.edges[0]?.node} eager />
            </div>
            <div>
              <h1 className="font-serif text-4xl text-parchment">{p.title}</h1>
              <p className="mt-3 text-2xl font-semibold text-gold-soft">{retiredSnapshot ? "Retired from new sales. Use the free explainer." : variant ? formatPrice(variant.price) : formatPrice(p.priceRange.minVariantPrice)}</p>
              {retiredSnapshot && <p className="mt-4 text-sm text-parchment/75">Your upload-to-explainer and printable Counsel brief are free. Existing buyers retain their report-access checks. <a href="/notice-analyzer" className="text-gold underline">Explain a notice free</a>.</p>}
              {p.variants.edges.length > 1 && (
                <select aria-label="Product option" value={variantIdx} onChange={(e) => setVariantIdx(Number(e.currentTarget.value))} className="mt-5 rounded-xl border border-parchment/15 bg-ink px-3 py-2 text-parchment">
                  {p.variants.edges.map((v, i) => <option key={v.node.id} value={i}>{v.node.title}{v.node.availableForSale ? "" : " — Sold out"}</option>)}
                </select>
              )}
              <p className="mt-5 whitespace-pre-line leading-7 text-parchment/75">{p.description}</p>
              <button
                type="button"
                disabled
                aria-label="Checkout coming soon"
                className="mt-7 rounded-full bg-gold/15 px-8 py-3 font-bold text-gold-soft disabled:cursor-not-allowed"
              >
                {retiredSnapshot ? "Retired · Not for sale" : held ? "In development · Not for sale" : "Checkout coming soon"}
              </button>
              <p className="mt-6 text-xs leading-5 text-parchment/50">Educational tool, not legal advice. Governing law is the authority.</p>
            </div>
          </div>
        )}
        {p ? <RelatedProducts handle={p.handle} /> : null}
        {preview && !p ? <a href="/shop" className="mt-6 inline-block text-gold underline">Back to shop</a> : null}
      </section>
    </SiteChrome>
  );
}
