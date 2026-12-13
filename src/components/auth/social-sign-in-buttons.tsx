import { useEffect, useState } from "react";
import { lovable } from "@/integrations/lovable";
import { supabase } from "@/integrations/supabase/client";
import { safeAccountPath, verifiedAccountUser } from "@/lib/account-entry";

/** Use the managed broker, then independently verify the account before entry. */
export function SocialSignInButtons({ destination, onSignedIn }: {
  destination?: string | undefined;
  onSignedIn: (path: string) => void | Promise<void>;
}) {
  const path = safeAccountPath(destination ?? "/dashboard/leads");
  const [busy, setBusy] = useState<"google" | "apple" | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    // The full-page broker returns to this public signup page, not an auth gate.
    void verifiedAccountUser(() => supabase.auth.getUser()).then(user => {
      if (active && user) void Promise.resolve(onSignedIn(path)).catch(() => {
        if (active) setError("Your account is signed in, but the inbox could not open. Please try again.");
      });
    });
    return () => { active = false; };
  }, [path, onSignedIn]);

  async function signIn(provider: "google" | "apple") {
    if (busy) return;
    setBusy(provider);
    setError(null);
    try {
      const callback = new URL("/signup", window.location.origin);
      callback.searchParams.set("redirect", path);
      const result = await lovable.auth.signInWithOAuth(provider, { redirect_uri: callback.href });
      if (result.error) throw new Error("Provider unavailable");
      if (result.redirected) return;
      const user = await verifiedAccountUser(() => supabase.auth.getUser());
      if (!user) throw new Error("Session unavailable");
      await onSignedIn(path);
    } catch {
      setError(`Sign in with ${provider === "google" ? "Google" : "Apple"} didn't finish. Please try again or use email.`);
    } finally {
      setBusy(null);
    }
  }

  return <div className="space-y-3" aria-busy={busy !== null}>
    <button type="button" disabled={busy !== null} onClick={() => void signIn("google")}
      className="flex h-11 w-full items-center justify-center gap-2.5 rounded-lg border border-[#8E918F] bg-[#131314] px-3 text-sm font-medium text-[#E3E3E3] disabled:opacity-60">
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" className="shrink-0"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>
      {busy === "google" ? "Opening Google…" : "Continue with Google"}
    </button>
    <button type="button" disabled={busy !== null} onClick={() => void signIn("apple")}
      className="h-11 w-full rounded-lg bg-white px-4 font-medium text-black disabled:opacity-60" style={{ fontFamily: "system-ui, sans-serif", fontSize: "18.9px" }}>
      {busy === "apple" ? "Opening Apple…" : "Continue with Apple"}
    </button>
    {error && <p role="alert" className="text-sm text-warn">{error}</p>}
  </div>;
}