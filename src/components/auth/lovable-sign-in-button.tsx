import { LovableMark } from "@lovable.dev/cloud-auth-js/react";
import { useRef, useState } from "react";

import { tw } from "@/components/counsel/page";
import { lovable } from "@/integrations/lovable/index";
import { supabase } from "@/integrations/supabase/client";
import { completeLovableSignIn } from "@/lib/lovable-oauth-session";

/** Managed "Continue with Lovable" sign-in. Returns to the public site root, never a protected route. */
export function LovableSignInButton({ onSignedIn }: { onSignedIn: () => void }) {
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleClick() {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    let redirected = false;
    try {
      const result = await completeLovableSignIn(
        () => lovable.auth.signInWithOAuth("lovable", { redirect_uri: window.location.origin }),
        () => supabase.auth.getSession(),
        (token) => supabase.auth.getUser(token),
      );
      if (result === "redirected") {
        redirected = true;
        return;
      }
      if (result === "signed-in") {
        onSignedIn();
      } else {
        setError("Sign in with Lovable didn't finish. Please try again or use email.");
      }
    } finally {
      if (!redirected) {
        inFlight.current = false;
        setBusy(false);
      }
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
