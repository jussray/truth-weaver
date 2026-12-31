import { useState } from "react";
import { ShoppingBag } from "lucide-react";

import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { formatPrice } from "@/lib/shopify";
import { useCartStore } from "@/stores/cart-store";

export function CartDrawer({ compact = false }: { compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const { items, clearCart } = useCartStore();
  const totalItems = items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <button data-testid="cart-button" aria-label="Cart" className={compact ? "relative rounded-full p-2 text-parchment/75 hover:text-gold" : "relative flex items-center gap-1.5 hover:text-gold"}>
          <ShoppingBag className={compact ? "h-5 w-5" : "h-4 w-4"} aria-hidden />
          {!compact && "Cart"}
          {totalItems > 0 && (
            <span className="absolute -right-2 -top-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-gold px-1 text-[10px] font-bold text-ink">{totalItems}</span>
          )}
        </button>
      </SheetTrigger>
      <SheetContent className="flex h-full w-full flex-col border-gold/20 bg-ink text-parchment sm:max-w-lg">
        <SheetHeader>
          <SheetTitle className="font-serif text-parchment">Your saved cart</SheetTitle>
          <SheetDescription className="text-parchment/60">
            {totalItems === 0 ? "Your saved cart is empty" : `${totalItems} saved item${totalItems !== 1 ? "s" : ""}`}
          </SheetDescription>
        </SheetHeader>
        {items.length === 0 ? (
          <div className="flex flex-1 items-center justify-center text-parchment/50">Nothing here yet.</div>
        ) : (
          <>
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pt-4">
              {items.map((item) => (
                <div key={item.variantId} className="flex gap-3">
                  <div className="h-16 w-16 shrink-0 overflow-hidden rounded-md bg-forest-deep">
                    {item.product.node.images.edges[0]?.node && <img src={item.product.node.images.edges[0].node.url} alt={item.product.node.title} className="h-full w-full object-cover" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{item.product.node.title}</p>
                    <p className="text-xs text-parchment/55">{item.selectedOptions.map((option) => option.value).join(" • ")}</p>
                    <p className="text-xs text-parchment/55">Saved display price: {formatPrice(item.price)} · Quantity {item.quantity}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="space-y-3 border-t border-gold/15 pt-4">
              <p data-testid="legacy-cart-notice" role="status" className="text-sm leading-6 text-parchment/70">
                This is a historical browser-saved cart, not a current quote or order. Shopify checkout is parked. No items can be submitted or charged.
              </p>
              <button type="button" onClick={clearCart} className="rounded-full border border-parchment/25 px-4 py-2 text-sm text-parchment hover:border-gold/50">
                Clear saved cart on this device
              </button>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
