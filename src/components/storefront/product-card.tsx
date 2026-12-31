import { Link } from "@tanstack/react-router";
import { ProductCover } from "@/components/storefront/product-cover";
import { formatPrice, type ShopifyProduct } from "@/lib/shopify";
import { isStorefrontVariantSellable, selectStorefrontVariant } from "@/lib/commerce/storefront-launch-guard";

export function ProductCard({ product }: { product: ShopifyProduct }) {
  const p = product.node;
  const variant = selectStorefrontVariant(p.variants.edges.map((entry) => entry.node), p.tags);
  const img = p.images.edges[0]?.node;
  const held = !!variant && !isStorefrontVariantSellable(variant.id, p.tags);
  const retiredSnapshot = p.handle === "truth-weaver-notice-analyzer" || variant?.id === "gid://shopify/ProductVariant/68176830562525";
  return (
    <article data-product-card className="flex flex-col overflow-hidden rounded-2xl border border-gold/20 bg-forest-deep/40">
      <Link to="/product/$handle" params={{ handle: p.handle }} aria-label={`View ${p.title}`} className="block aspect-[4/3] bg-ink">
        <ProductCover title={p.title} image={img} />
      </Link>
      <div className="flex flex-1 flex-col p-5">
        <Link to="/product/$handle" params={{ handle: p.handle }} className="font-serif text-xl text-parchment hover:text-gold">{p.title}</Link>
        <p className="mt-2 line-clamp-3 flex-1 text-sm text-parchment/65">{p.description}</p>
        <div className="mt-4 flex items-center justify-between gap-3">
          <span className="font-semibold text-gold-soft">{retiredSnapshot ? "Use the free explainer" : formatPrice(variant?.price ?? p.priceRange.minVariantPrice)}</span>
          <button type="button" disabled aria-label="Checkout coming soon" className="rounded-full bg-gold/15 px-4 py-2 text-sm font-bold text-gold-soft disabled:cursor-not-allowed">
            {retiredSnapshot ? "Retired" : held ? "In development · Not for sale" : "Checkout coming soon"}
          </button>
        </div>
      </div>
    </article>
  );
}
