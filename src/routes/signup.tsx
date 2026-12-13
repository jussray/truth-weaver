import { AccountWelcome } from "@/components/auth/account-welcome";
import { z } from "zod";
import { safeAccountPath } from "@/lib/account-entry";
import { pageHead } from "@/lib/seo";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";

import { CounselPage, StateBox, tw } from "@/components/counsel/page";
import { LovableSignInButton } from "@/components/auth/lovable-sign-in-button";
import { SocialSignInButtons } from "@/components/auth/social-sign-in-buttons";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/signup")({
  validateSearch: z.object({ redirect: z.string().optional() }),
  head: () =>
    pageHead({ path: '/signup', title: 'Create account — Truth Weaver Counsel', description: 'Private Truth Weaver account page.', noindex: true }),
  component: SignupPage,
});

export function SignupPage() {
  const navigate = useNavigate();
  const { redirect } = Route.useSearch();
  const destination = safeAccountPath(redirect);
  const onSocialSignedIn = useCallback(async (path: string) => {
    await navigate({ to: path, replace: true });
  }, [navigate]);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: `${window.location.origin}/dashboard` },
      });
      // Duplicate and unconfirmed accounts receive the same public response.
      if (error?.code === "email_exists" || error?.code === "user_already_exists") {
        setSent(true);
        return;
      }
      if (error || !data.user) {
        setError("Account creation could not complete. Please try again.");
        return;
      }
      if (data.session && data.user.identities?.length !== 0) {
        await navigate({ to: destination, replace: true });
        return;
      }
      setSent(true);
    } catch {
      setError("Account creation could not complete. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <CounselPage title="Create account" eyebrow="Account">
      <AccountWelcome compact />
      {sent ? (
        <div className={`${tw.card} mx-auto max-w-md`}>
          <StateBox kind="empty">Check your email to confirm your account, then sign in.</StateBox>
          <Link to="/login" search={{ redirect }} className={`${tw.ghost} mt-4`}>Go to sign in</Link>
        </div>
      ) : (
        <form inert={!ready} aria-busy={!ready || busy} onSubmit={submit} className={`${tw.card} mx-auto max-w-md space-y-4`}>
          <LovableSignInButton onSignedIn={() => navigate({ to: destination, replace: true })} />
          <SocialSignInButtons destination={redirect} onSignedIn={onSocialSignedIn} />
          <div className="flex items-center gap-3 text-xs uppercase tracking-[0.18em] text-parchment/50">
            <span className="h-px flex-1 bg-parchment/15" />
            or
            <span className="h-px flex-1 bg-parchment/15" />
          </div>
          <label className="block space-y-1">
            <span className={tw.label}>Email</span>
            <input className={tw.input} type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="block space-y-1">
            <span className={tw.label}>Password (min 8)</span>
            <input className={tw.input} type="password" autoComplete="new-password" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          {error && <StateBox kind="error">{error}</StateBox>}
          <button className={tw.btn} disabled={!ready || busy} type="submit">{!ready ? "Preparing account form…" : busy ? "Creating…" : "Create account"}</button>
          <p className="text-sm text-parchment/70">Have an account? <Link to="/login" search={{ redirect }} className="text-gold">Sign in</Link></p>
        </form>
      )}
    </CounselPage>
  );
}
