import { createFileRoute } from "@tanstack/react-router";

import { ProductCover } from "@/components/storefront/product-cover";
import { SiteChrome } from "@/components/storefront/site-chrome";
import { REPORT_OFFERS } from "@/lib/commerce/report-catalog";
import { NOTICE_OFFERS } from "@/lib/notice-offers";
import { pageHead } from "@/lib/seo";

type Preview = { label: string; description: string; priceUsd: number; retired?: true };
function fromResource({ label, summary, priceUsd }: (typeof REPORT_OFFERS)[keyof typeof REPORT_OFFERS]): Preview {
  return { label, description: summary, priceUsd };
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
    pageHead({ path: "/shop", title: "Legal Tool | Truth Weaver Counsel", description: "A planned educational resource from Truth Weaver Counsel.", noindex: true }),
  component: ProductPage,
});

function ProductPage() {
  const { handle } = Route.useParams();
  const preview = previews.get(handle);

  return (
    <SiteChrome>
      <section className="mx-auto max-w-6xl px-5 py-14 sm:px-6">
        {!preview ? (
          <h1 className="font-serif text-4xl text-parchment">Product not found</h1>
        ) : (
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
                </>
              ) : (
                <>
                  <p className="mt-3 text-2xl font-semibold text-gold-soft">${preview.priceUsd} planned · Not for sale</p>
                  <p className="mt-5 leading-7 text-parchment/75">{preview.description}</p>
                </>
              )}
              <p className="mt-6 text-xs leading-5 text-parchment/50">Educational tool, not legal advice. Governing law is the authority.</p>
            </div>
          </div>
        )}
        <div className="mt-6 flex flex-wrap gap-4">
          <a href="/shop" className="text-gold underline">Back to shop</a>
          <a href="/notice-analyzer" className="text-gold underline">Explain a notice free</a>
        </div>
      </section>
    </SiteChrome>
  );
}
