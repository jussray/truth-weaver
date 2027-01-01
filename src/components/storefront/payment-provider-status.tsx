export function PaymentProviderStatus() {
  return (
    <section
      data-testid="payment-provider-status"
      aria-label="Payment provider availability"
      className="mt-8 rounded-2xl border border-gold/25 bg-[linear-gradient(135deg,var(--forest-deep),var(--ink)_70%,color-mix(in_oklab,var(--violet-accent)_24%,var(--ink)))] p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.24em] text-gold">Payments &amp; availability</p>
          <h2 className="mt-2 font-serif text-2xl text-parchment">JussPay is the intended payment layer</h2>
        </div>
        <span className="rounded-full border border-gold/35 px-3 py-1 text-xs font-semibold uppercase tracking-[0.14em] text-gold-soft">
          Checkout not yet available
        </span>
      </div>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-parchment/75">
        Paid checkout stays off while provider settlement, order ownership, entitlements and private report delivery are verified.
        Nothing in this shop creates an order or charges a payment method.
      </p>
      <div className="mt-5 grid gap-3 md:grid-cols-3">
        <article className="rounded-xl border border-parchment/10 bg-ink/45 p-4" data-testid="provider-stripe">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-semibold text-parchment">Stripe</h3>
            <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-gold-soft">Source adapter only</span>
          </div>
          <p className="mt-2 text-sm leading-6 text-parchment/65">
            A Stripe checkout helper exists in source, but no public shop route calls it. The JussPay paid-proof route is separate; live checkout and fulfillment are not verified.
          </p>
        </article>
        <article className="rounded-xl border border-parchment/10 bg-ink/45 p-4" data-testid="provider-paypal">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-semibold text-parchment">PayPal</h3>
            <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-gold-soft">Unmounted sandbox</span>
          </div>
          <p className="mt-2 text-sm leading-6 text-parchment/65">
            A PayPal Orders v2 sandbox adapter exists in JussPay, but no customer route or entitlement writer uses it. No live payment is claimed.
          </p>
        </article>
        <article className="rounded-xl border border-parchment/10 bg-ink/45 p-4" data-testid="provider-shopify">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-semibold text-parchment">Shopify</h3>
            <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-gold-soft">Coming soon</span>
          </div>
          <p className="mt-2 text-sm leading-6 text-parchment/65">
            Shopify checkout is parked and is not accepting payments. Existing catalog entries are display-only until a separately approved reopening.
          </p>
        </article>
      </div>
    </section>
  );
}
