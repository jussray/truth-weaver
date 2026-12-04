import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";

import { supabase } from "@/integrations/supabase/client";

/** Optional public-page session discovery. Protected routes must still verify getUser(). */
function authConfigured(): boolean {
  const env = typeof process === "undefined" ? undefined : process.env;
  return Boolean(
    (import.meta.env["VITE_SUPABASE_URL"] || env?.["SUPABASE_URL"]) &&
    (import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] || env?.["SUPABASE_PUBLISHABLE_KEY"]),
  );
}

export function useSession() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let active = true;
    let revision = 0;
    let unsubscribe: (() => void) | undefined;
    function failClosed() {
      if (!active) return;
      setSession(null);
      setUnavailable(true);
      setLoading(false);
    }
    if (!authConfigured()) {
      failClosed();
      return;
    }
    try {
      const auth = supabase.auth;
      const readRevision = revision;
      const read = auth.getSession();
      void read.then(({ data, error }) => {
        if (!active || revision !== readRevision) return;
        if (error) { failClosed(); return; }
        setSession(data.session);
        setUnavailable(false);
        setLoading(false);
      }).catch(() => { if (revision === readRevision) failClosed(); });
      const { data: sub } = auth.onAuthStateChange((_event, next) => {
        if (!active) return;
        revision += 1;
        setSession(next);
        setUnavailable(false);
        setLoading(false);
      });
      unsubscribe = () => sub.subscription.unsubscribe();
    } catch {
      revision += 1;
      failClosed();
    }
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  return { session, user: session?.user ?? null, loading, unavailable };
}
