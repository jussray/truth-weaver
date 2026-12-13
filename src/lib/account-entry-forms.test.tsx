// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const doubles = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  signUp: vi.fn(),
  navigate: vi.fn(),
  redirect: "/dashboard/leads",
}));

vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  createFileRoute: () => (options: unknown) => ({ options, useSearch: () => ({ redirect: doubles.redirect }) }),
  Link: ({ children }: { children: ReactNode }) => <span>{children}</span>,
  useNavigate: () => doubles.navigate,
}));
vi.mock("@/components/auth/lovable-sign-in-button", () => ({ LovableSignInButton: () => null }));
vi.mock("@/components/auth/social-sign-in-buttons", () => ({ SocialSignInButtons: () => null }));
vi.mock("@/components/counsel/page", () => ({
  CounselPage: ({ children }: { children: ReactNode }) => <>{children}</>,
  StateBox: ({ kind, children }: { kind: string; children: ReactNode }) => (
    <div role={kind === "error" ? "alert" : "status"}>{children}</div>
  ),
  tw: {},
}));
vi.mock("@/lib/seo", () => ({ pageHead: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: doubles } }));

import { LoginPage as Login } from "@/routes/login";
import { SignupPage as Signup } from "@/routes/signup";
const user = { identities: [{ id: "fake" }] };
const session = { access_token: "synthetic" };
const credentials = { email: "fixture@example.invalid", password: "synthetic-test-password" };
const loginError = "Sign in could not complete. Check your details or try again.";
const signupError = "Account creation could not complete. Please try again.";
const confirmation = "Check your email to confirm your account, then sign in.";

function submit(kind: "Sign in" | "Create account") {
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: credentials.email } });
  fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: credentials.password } });
  const button = screen.getByRole("button", { name: kind });
  fireEvent.submit(button.closest("form")!);
  return button as HTMLButtonElement;
}

beforeEach(() => {
  vi.resetAllMocks();
  doubles.redirect = "/dashboard/leads";
});
afterEach(cleanup);

describe("isolated password auth submission", () => {
  it("does not navigate if sign-in returns no session", async () => {
    doubles.signInWithPassword.mockResolvedValue({ data: { user, session: null }, error: null });
    render(<Login />);
    const button = submit("Sign in");
    expect((await screen.findByRole("alert")).textContent).toBe(loginError);
    expect(button.disabled).toBe(false);
    expect(doubles.navigate).not.toHaveBeenCalled();
  });

  it("reenables the login form if the request throws", async () => {
    doubles.signInWithPassword.mockRejectedValue(new Error("internal transport details"));
    render(<Login />);
    const button = submit("Sign in");
    expect((await screen.findByRole("alert")).textContent).toBe(loginError);
    expect(button.disabled).toBe(false);
  });

  it("uses the existing destination policy only when sign-in returns a user and session", async () => {
    doubles.signInWithPassword.mockResolvedValue({ data: { user, session }, error: null });
    render(<Login />);
    submit("Sign in");
    await waitFor(() => expect(doubles.navigate).toHaveBeenCalledWith({ to: "/dashboard/leads", replace: true }));
    expect(doubles.signInWithPassword).toHaveBeenCalledWith(credentials);
  });

  it("preserves a safe requested destination when signup immediately establishes a session", async () => {
    doubles.signUp.mockResolvedValue({ data: { user, session }, error: null });
    render(<Signup />);
    submit("Create account");
    await waitFor(() => expect(doubles.navigate).toHaveBeenCalledWith({ to: "/dashboard/leads", replace: true }));
    expect(doubles.signUp).toHaveBeenCalledWith({
      ...credentials, options: { emailRedirectTo: `${window.location.origin}/dashboard` },
    });
  });

  for (const [label, result] of [
    ["unconfirmed account", { data: { user, session: null }, error: null }],
    ["redacted duplicate account", { data: { user: { identities: [] }, session: null }, error: null }],
    ["provider duplicate error", { data: { user: null, session: null }, error: { code: "user_already_exists" } }],
  ] as const) {
    it(`uses the same confirmation feedback for ${label}`, async () => {
      doubles.signUp.mockResolvedValue(result);
      render(<Signup />);
      submit("Create account");
      expect((await screen.findByRole("status")).textContent).toBe(confirmation);
      expect(doubles.navigate).not.toHaveBeenCalled();
    });
  }

  it("does not claim registration succeeded when there is no user", async () => {
    doubles.signUp.mockResolvedValue({ data: { user: null, session: null }, error: null });
    render(<Signup />);
    const button = submit("Create account");
    expect((await screen.findByRole("alert")).textContent).toBe(signupError);
    expect(button.disabled).toBe(false);
  });

  it("reenables signup after a thrown request without showing provider detail", async () => {
    doubles.signUp.mockRejectedValue(new Error("internal transport details"));
    render(<Signup />);
    const button = submit("Create account");
    expect((await screen.findByRole("alert")).textContent).toBe(signupError);
    expect(button.disabled).toBe(false);
  });
});
