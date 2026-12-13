// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ getUser: vi.fn(), upsert: vi.fn(), saved: { display_name: "", avatar_url: "https://example.com/old.png" as string | null } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { getUser: mocks.getUser } } }));
vi.mock("@/lib/account-profile-client", () => ({ profileClient: { from: () => ({
  select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: mocks.saved, error: null }) }) }),
  upsert: mocks.upsert,
}) } }));
import { AccountProfile } from "@/components/auth/account-profile";
beforeEach(() => {
  vi.resetAllMocks();
  mocks.saved = { display_name: "", avatar_url: "https://example.com/old.png" };
  mocks.getUser.mockResolvedValue({ data: { user: { id: "owner" } }, error: null });
  mocks.upsert.mockImplementation((profile) => ({ select: () => ({ single: async () => ({ data: profile, error: null }) }) }));
});
afterEach(cleanup);
describe("private profile saving", () => {
  it("allows replacing an unavailable avatar without carrying the old failure forward", async () => {
    render(<AccountProfile userId="owner" />);
    const oldImage = await screen.findByRole("img", { name: "Your avatar" });
    fireEvent.error(oldImage);
    await screen.findByText(/Your avatar image could not load/);
    fireEvent.change(screen.getByLabelText("Avatar image link (optional)"), { target: { value: "https://example.com/new.png" } });
    fireEvent.click(screen.getByRole("button", { name: "Save profile" }));
    await screen.findByText("Your profile was saved.");
    expect(screen.getByRole("img", { name: "Your avatar" }).getAttribute("src")).toBe("https://example.com/new.png");
    expect(screen.queryByText(/Your avatar image could not load/)).toBeNull();
  });
  it("does not write when verified identity differs from the mounted account", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: "other" } }, error: null });
    render(<AccountProfile userId="owner" />);
    await screen.findByRole("button", { name: "Save profile" });
    fireEvent.click(screen.getByRole("button", { name: "Save profile" }));
    await screen.findByText("Your account could not be verified. Sign in again.");
    expect(mocks.upsert).not.toHaveBeenCalled();
  });
  it("does not claim a saved profile when persistence fails", async () => {
    mocks.upsert.mockReturnValue({ select: () => ({ single: async () => ({ data: null, error: { message: "denied" } }) }) });
    render(<AccountProfile userId="owner" />);
    await screen.findByRole("button", { name: "Save profile" });
    fireEvent.click(screen.getByRole("button", { name: "Save profile" }));
    await screen.findByText("Your profile could not be saved. Please try again.");
    await waitFor(() => expect(screen.queryByText("Your profile was saved.")).toBeNull());
  });
});
