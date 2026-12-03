import { describe, expect, it, vi } from "vitest";
import { Route as MerchantRoute } from "@/routes/merchant";

const getMerchantUser = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getUser: getMerchantUser } },
}));
vi.mock("@/lib/merchant/portal.functions", () => ({ getMerchantAccess: vi.fn() }));
import { safeAccountPath, verifiedAccountUser } from "./account-entry";

describe("post-login return destination", () => {
  it("keeps intended internal destinations", () => {
    expect(safeAccountPath("/dashboard")).toBe("/dashboard");
    expect(safeAccountPath("/merchant/orders")).toBe("/merchant/orders");
    expect(safeAccountPath("/dashboard?tab=reports#recent")).toBe("/dashboard?tab=reports#recent");
  });
  it("fails closed for external, ambiguous or malformed destinations", () => {
    for (const path of [undefined, "", "https://example.invalid", "//example.invalid", "/\\example.invalid", "/%2fexample.invalid", "/%5cexample.invalid", "/\n/example.invalid", "/%0a/example.invalid", "/%zz"]) {
      expect(safeAccountPath(path)).toBe("/dashboard");
    }
  });
  it("rejects normalized double-slash paths", () => {
    expect(safeAccountPath("/a/..//example.invalid")).toBe("/dashboard");
  });
});

describe("verified account route entry", () => {
  const user = { id: "fixture-user" };
  it("denies entry when auth configuration is missing", async () => {
    expect(await verifiedAccountUser(() => { throw new Error("missing configuration"); })).toBeNull();
  });
  it("denies entry when the provider rejects", async () => {
    expect(await verifiedAccountUser(async () => { throw new Error("network"); })).toBeNull();
  });
  it("rejects a user accompanying a provider error", async () => {
    expect(await verifiedAccountUser(async () => ({ data: { user }, error: new Error("invalid") }))).toBeNull();
  });
  it("denies entry without a user", async () => {
    expect(await verifiedAccountUser(async () => ({ data: { user: null }, error: null }))).toBeNull();
  });
  it("returns only a verified user", async () => {
    expect(await verifiedAccountUser(async () => ({ data: { user }, error: null }))).toBe(user);
  });
});


describe("merchant route entry", () => {
  const check = MerchantRoute.options.beforeLoad!;
  const input = { location: { pathname: "/merchant/products" } } as Parameters<typeof check>[0];
  const redirectToLogin = { options: { to: "/login", search: { redirect: "/merchant/products" } } };

  it("redirects to sign-in when the auth client cannot initialize", async () => {
    getMerchantUser.mockImplementationOnce(() => { throw new Error("missing configuration"); });
    await expect(check(input)).rejects.toMatchObject(redirectToLogin);
  });

  it("rejects a claimed user when the auth provider returns an error", async () => {
    getMerchantUser.mockResolvedValueOnce({ data: { user: { email: "merchant@example.invalid" } }, error: new Error("invalid auth") });
    await expect(check(input)).rejects.toMatchObject(redirectToLogin);
  });

  it("preserves verified account context for the separate merchant role gate", async () => {
    getMerchantUser.mockResolvedValueOnce({ data: { user: { email: "merchant@example.invalid" } }, error: null });
    await expect(check(input)).resolves.toEqual({ email: "merchant@example.invalid" });
  });
});
