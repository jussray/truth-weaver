// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ oauth: vi.fn(), getUser: vi.fn() }));
vi.mock("@/integrations/lovable", () => ({ lovable: { auth: { signInWithOAuth: mocks.oauth } } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { getUser: mocks.getUser } } }));
vi.mock("@/components/counsel/page", () => ({ tw: { ghost: "" } }));
import { LovableSignInButton } from "@/components/auth/lovable-sign-in-button";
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

describe("managed Lovable sign-in session gate", () => {
  it("verifies the account before navigation and preserves the root return", async () => {
    const navigate = vi.fn();
    mocks.oauth.mockResolvedValue({ error: null, redirected: false });
    mocks.getUser.mockResolvedValue({ data: { user: { id: "verified-user" } }, error: null });
    render(<LovableSignInButton onSignedIn={navigate} />);
    fireEvent.click(screen.getByRole("button", { name: "Continue with Lovable" }));
    await waitFor(() => expect(navigate).toHaveBeenCalledTimes(1));
    expect(mocks.oauth).toHaveBeenCalledWith("lovable", { redirect_uri: window.location.origin });
    expect(mocks.getUser).toHaveBeenCalledTimes(1);
    expect(mocks.getUser.mock.invocationCallOrder[0]).toBeLessThan(navigate.mock.invocationCallOrder[0]!);
  });

  for (const [label, read] of [
    ["missing user", { data: { user: null }, error: null }],
    ["provider verification error", { data: { user: { id: "unverified-user" } }, error: new Error("private details") }],
  ] as const) {
    it(`rejects a broker success with ${label}`, async () => {
      const navigate = vi.fn();
      mocks.oauth.mockResolvedValue({ error: null, redirected: false });
      mocks.getUser.mockResolvedValue(read);
      render(<LovableSignInButton onSignedIn={navigate} />);
      fireEvent.click(screen.getByRole("button", { name: "Continue with Lovable" }));
      expect((await screen.findByRole("alert")).textContent).toContain("use email");
      expect(screen.getByRole("alert").textContent).not.toContain("private details");
      expect(navigate).not.toHaveBeenCalled();
      expect((screen.getByRole("button", { name: "Continue with Lovable" }) as HTMLButtonElement).disabled).toBe(false);
    });
  }

  it("catches rejected broker or account verification and leaves retry available", async () => {
    const navigate = vi.fn();
    mocks.oauth.mockRejectedValueOnce(new Error("private broker details"))
      .mockResolvedValueOnce({ error: null, redirected: false });
    mocks.getUser.mockRejectedValueOnce(new Error("private verifier details"));
    render(<LovableSignInButton onSignedIn={navigate} />);
    fireEvent.click(screen.getByRole("button", { name: "Continue with Lovable" }));
    expect((await screen.findByRole("alert")).textContent).not.toContain("private");
    fireEvent.click(screen.getByRole("button", { name: "Continue with Lovable" }));
    expect((await screen.findByRole("alert")).textContent).not.toContain("private");
    expect(mocks.getUser).toHaveBeenCalledTimes(1);
    expect(navigate).not.toHaveBeenCalled();
    expect((screen.getByRole("button", { name: "Continue with Lovable" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("does not verify or navigate prematurely after a full-page redirect", async () => {
    const navigate = vi.fn();
    mocks.oauth.mockResolvedValue({ error: null, redirected: true });
    render(<LovableSignInButton onSignedIn={navigate} />);
    fireEvent.click(screen.getByRole("button", { name: "Continue with Lovable" }));
    await waitFor(() => expect((screen.getByRole("button", { name: "Continue with Lovable" }) as HTMLButtonElement).disabled).toBe(false));
    expect(mocks.getUser).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });
});
