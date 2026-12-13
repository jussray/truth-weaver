// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ oauth: vi.fn(), getUser: vi.fn() }));
vi.mock("@/integrations/lovable", () => ({ lovable: { auth: { signInWithOAuth: mocks.oauth } } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { getUser: mocks.getUser } } }));
import { SocialSignInButtons } from "@/components/auth/social-sign-in-buttons";
beforeEach(() => {
  vi.resetAllMocks();
  mocks.getUser.mockResolvedValue({ data: { user: null }, error: null });
});
afterEach(cleanup);
describe("managed signup session gate", () => {
  for (const provider of ["google", "apple"] as const) {
    it(`verifies ${provider} identity before opening the requested inbox`, async () => {
      const navigate = vi.fn();
      mocks.oauth.mockImplementation(async () => {
        mocks.getUser.mockResolvedValue({ data: { user: { id: "verified-user" } }, error: null });
        return { error: null, redirected: false };
      });
      render(<SocialSignInButtons destination="/dashboard/leads" onSignedIn={navigate} />);
      fireEvent.click(screen.getByRole("button", { name: `Continue with ${provider === "google" ? "Google" : "Apple"}` }));
      await waitFor(() => expect(navigate).toHaveBeenCalledWith("/dashboard/leads"));
      expect(mocks.oauth).toHaveBeenCalledWith(provider, { redirect_uri: `${window.location.origin}/signup?redirect=%2Fdashboard%2Fleads` });
    });
  }
  it("does not treat a broker result as a verified session", async () => {
    const navigate = vi.fn();
    mocks.oauth.mockResolvedValue({ error: null, redirected: false });
    render(<SocialSignInButtons onSignedIn={navigate} />);
    fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
    await screen.findByRole("alert");
    expect(navigate).not.toHaveBeenCalled();
  });
  it("catches rejected provider discovery and allows retry without leaking details", async () => {
    mocks.oauth.mockRejectedValue(new Error("private provider diagnostics"));
    render(<SocialSignInButtons onSignedIn={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Continue with Apple" }));
    expect((await screen.findByRole("alert")).textContent).not.toContain("private provider diagnostics");
    expect((screen.getByRole("button", { name: "Continue with Apple" }) as HTMLButtonElement).disabled).toBe(false);
  });
  it("preserves a full-page redirect without prematurely entering the inbox", async () => {
    const navigate = vi.fn();
    mocks.oauth.mockResolvedValue({ error: null, redirected: true });
    render(<SocialSignInButtons destination="https://attacker.invalid" onSignedIn={navigate} />);
    fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
    await waitFor(() => expect(mocks.oauth).toHaveBeenCalledWith("google", { redirect_uri: `${window.location.origin}/signup?redirect=%2Fdashboard` }));
    expect(navigate).not.toHaveBeenCalled();
  });
});