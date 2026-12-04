import { AccountWelcome } from "@/components/auth/account-welcome";
import { pageHead } from "@/lib/seo";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";

import { CounselPage, StateBox, tw } from "@/components/counsel/page";
import { LovableSignInButton } from "@/components/auth/lovable-sign-in-button";
import { supabase } from "@/integrations/supabase/client";

import { safeAccountPath } from "@/lib/account-entry";

export const Route = createFileRoute("/login")({
  validateSearch: z.object({ redirect: z.string().optional() }),
  head: () =>
    pageHead({ path: '/login', title: 'Sign in — Truth Weaver Counsel', description: 'Private Truth Weaver account page.', noindex: true }),
  component: LoginPage,
});

export function LoginPage() {
  const { redirect } = Route.useSearch();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error || !data.session || !data.user) {
        setError("Sign in could not complete. Check your details or try again.");
        return;
      }
      await navigate({ to: safeAccountPath(redirect), replace: true });
    } catch {
      setError("Sign in could not complete. Check your details or try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <CounselPage title="Sign in" eyebrow="Account">
      <AccountWelcome compact />
      <form inert={!ready} aria-busy={!ready || busy} onSubmit={submit} className={`${tw.card} mx-auto max-w-md space-y-4`}>
        <LovableSignInButton onSignedIn={() => navigate({ to: safeAccountPath(redirect), replace: true })} />
        <div className="flex items-center gap-3 text-xs uppercase tracking-[0.18em] text-parchment/50"><span className="h-px flex-1 bg-parchment/15" />or<span className="h-px flex-1 bg-parchment/15" /></div>
        <label className="block space-y-1">
          <span className={tw.label}>Email</span>
          <input className={tw.input} type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="block space-y-1">
          <span className={tw.label}>Password</span>
          <input className={tw.input} type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {error && <StateBox kind="error">{error}</StateBox>}
        <button className={tw.btn} disabled={!ready || busy} type="submit">{!ready ? "Preparing sign in…" : busy ? "Signing in…" : "Sign in"}</button>
        <div className="flex justify-between text-sm text-parchment/70">
          <Link to="/forgot-password" className="hover:text-gold">Forgot password?</Link>
          <Link to="/signup" search={{ redirect }} className="hover:text-gold">Create account</Link>
        </div>
      </form>
    </CounselPage>
  );
}
