import { LovableMark } from "@lovable.dev/cloud-auth-js/react";
import { useState } from "react";

import { tw } from "@/components/counsel/page";
import { lovable } from "@/integrations/lovable";
import { supabase } from "@/integrations/supabase/client";
import { verifiedAccountUser } from "@/lib/account-entry";

/** Managed "Continue with Lovable" sign-in. Returns to the public site root, never a protected route. */
export function LovableSignInButton({ onSignedIn }: { onSignedIn: () => void | Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleClick() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await lovable.auth.signInWithOAuth("lovable", { redirect_uri: window.location.origin });
      if (result.error) throw new Error("Provider unavailable");
      if (result.redirected) return;
      const user = await verifiedAccountUser(() => supabase.auth.getUser());
      if (!user) throw new Error("Session unavailable");
      await onSignedIn();
    } catch {
      setError("Sign in with Lovable didn't finish. Please try again or use email.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <button type="button" onClick={handleClick} disabled={busy} className={`${tw.ghost} w-full`}>
        <LovableMark />
        {busy ? "Opening Lovable…" : "Continue with Lovable"}
      </button>
      {error ? <p role="alert" className="text-sm text-warn">{error}</p> : null}
    </div>
  );
}
