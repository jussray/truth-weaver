// @vitest-environment jsdom
import { createElement, Suspense, type ComponentType } from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  authed: vi.fn(),
  listProducts: vi.fn(),
  changePrice: vi.fn(),
  listAuditLog: vi.fn(),
  createInvite: vi.fn(),
}));

// Exercise the real route components, but isolate every external boundary.
// Never use a merchant session, network request, real product or provider write.
// Vite splits route components through the real router's lazyRouteComponent.
// Preserve the router exports and only intercept route registration.
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...await importOriginal<typeof import("@tanstack/react-router")>(),
  createFileRoute: () => (options: unknown) => ({ options }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getSession: mocks.getSession } },
}));
vi.mock("@/lib/merchant/authed-call", () => ({ authed: mocks.authed }));
vi.mock("@/lib/merchant/portal.functions", () => ({
  listMerchantProducts: mocks.listProducts,
  changeMerchantVariantPrice: mocks.changePrice,
  listAuditLog: mocks.listAuditLog,
  createVendorInvite: mocks.createInvite,
}));

import { Route as ProductsRoute } from "../../routes/merchant.products";
import { Route as AuditRoute } from "../../routes/merchant.audit-log";

const productId = "gid://shopify/Product/123";
const variantId = "gid://shopify/ProductVariant/456";
const fixture = {
  products: [{ id: productId, title: "Synthetic fixture", status: "DRAFT",
    variants: [{ id: variantId, title: "Default", sku: "TEST-ONLY", price: "20.00" }] }],
  error: null,
};

function mount(route: { options: { component?: unknown } }) {
  const Component = route.options.component as ComponentType;
  render(createElement(Suspense, { fallback: null }, createElement(Component)));
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getSession.mockResolvedValue({ data: { session: { access_token: "synthetic-test-token" } }, error: null });
  mocks.authed.mockImplementation(async (fn: unknown) => {
    if (fn === mocks.listProducts) return fixture;
    throw new Error("Unexpected synthetic boundary call");
  });
});
afterEach(cleanup);

async function openConfirmation() {
  mount(ProductsRoute);
  const input = await screen.findByLabelText("Price for Synthetic fixture Default");
  fireEvent.change(input, { target: { value: "22.00" } });
  fireEvent.click(screen.getByRole("button", { name: "Review change" }));
  const dialog = screen.getByRole("dialog");
  return {
    dialog,
    phrase: within(dialog).getByLabelText("Confirmation phrase"),
    confirm: within(dialog).getByRole<HTMLButtonElement>("button", { name: "Confirm change" }),
  };
}

describe("merchant price UI — synthetic boundaries only", () => {
  it("requires the exact confirmation, sends the expected prior price, and displays the verified change", async () => {
    mocks.changePrice.mockResolvedValue({ verified: true, unchanged: false, price: "22.00" });
    const { dialog, phrase, confirm } = await openConfirmation();
    expect(within(dialog).getByTestId("price-diff").textContent).toContain("$20.00");
    expect(confirm.disabled).toBe(true);
    fireEvent.change(phrase, { target: { value: "PRICE 999 22.00" } });
    expect(confirm.disabled).toBe(true);
    expect(mocks.changePrice).not.toHaveBeenCalled();
    fireEvent.change(phrase, { target: { value: "PRICE 456 22.00" } });
    expect(confirm.disabled).toBe(false);
    fireEvent.click(confirm);
    await waitFor(() => expect(mocks.changePrice).toHaveBeenCalledTimes(1));
    expect(mocks.changePrice).toHaveBeenCalledWith({ data: {
      authAccessToken: "synthetic-test-token", productId, variantId, price: "22.00",
      expectedCurrentPrice: "20.00", confirmation: "PRICE 456 22.00",
    } });
    expect((await screen.findByTestId("price-notice")).textContent).toContain("from $20.00 to $22.00");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("does not claim success when the provider boundary rejects", async () => {
    mocks.changePrice.mockRejectedValue(new Error("Synthetic readback failure"));
    const { phrase, confirm } = await openConfirmation();
    fireEvent.change(phrase, { target: { value: "PRICE 456 22.00" } });
    fireEvent.click(confirm);
    expect((await screen.findByTestId("price-notice")).textContent).toContain("Change not verified");
    expect(screen.getByTestId("price-notice").getAttribute("role")).toBe("alert");
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(mocks.changePrice).toHaveBeenCalledTimes(1);
  });

  it("renders an existing synthetic audit receipt without creating an audit record", async () => {
    mocks.authed.mockImplementation(async (fn: unknown) => {
      if (fn !== mocks.listAuditLog) throw new Error("Unexpected synthetic boundary call");
      return [{ id: "synthetic-receipt", action: "variant_price", target: variantId,
        outcome: "succeeded", created_at: "2026-01-01T00:00:00Z",
        before_state: { price: "20.00" }, requested_state: { price: "22.00" },
        detail: "Price readback 22.00 USD" }];
    });
    mount(AuditRoute);
    await waitFor(() => expect(screen.getByTestId("audit-rows").textContent).toContain("Price readback 22.00 USD"));
    expect(screen.getByTestId("audit-rows").textContent).toContain("variant_price");
    expect(mocks.changePrice).not.toHaveBeenCalled();
    expect(mocks.createInvite).not.toHaveBeenCalled();
  });
});
