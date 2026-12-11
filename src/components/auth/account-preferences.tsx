import { useEffect, useState } from "react";
import { StateBox, tw } from "@/components/counsel/page";
import { supabase } from "@/integrations/supabase/client";
import { recordWorkspaceOpen } from "@/lib/account-activity";

export function AccountPreferences({ userId }: { userId: string }) {
  const [newsletter, setNewsletter] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const [inboxAnalytics, setInboxAnalytics] = useState<boolean | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "saving" | "unavailable">("loading");
  const [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    setState("loading");
    setMessage("");
    setInboxAnalytics(null);
    void (async () => {
      try {
        const [preferences, inbox] = await Promise.all([
          supabase.from("tw_account_preferences").select("newsletter_opt_in,analytics_opt_in").eq("user_id", userId).maybeSingle(),
          // A missing column must not make the existing preferences unusable.
          Promise.resolve(supabase.from("tw_account_preferences").select("inquiry_analytics_opt_in").eq("user_id", userId).maybeSingle()).catch(() => null),
        ]);
        if (!active) return;
        if (preferences.error) { setState("unavailable"); return; }
        setNewsletter(preferences.data?.newsletter_opt_in === true);
        setAnalytics(preferences.data?.analytics_opt_in === true);
        if (inbox && !inbox.error) setInboxAnalytics(inbox.data?.inquiry_analytics_opt_in === true);
        setState("ready");
      } catch { if (active) setState("unavailable"); }
    })();
    return () => { active = false; };
  }, [userId]);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state !== "ready") return;
    setState("saving"); setMessage("");
    try {
      const { data: identity, error: authError } = await supabase.auth.getUser();
      if (authError || identity.user?.id !== userId) throw new Error("Account unavailable");
      const { error } = await supabase.from("tw_account_preferences").upsert({ user_id: userId, newsletter_opt_in: newsletter, analytics_opt_in: analytics, ...(inboxAnalytics === null ? {} : { inquiry_analytics_opt_in: inboxAnalytics }) }, { onConflict: "user_id" });
      if (error) throw new Error("Preferences unavailable");
      setMessage("Your preferences were saved. Newsletter delivery is not yet enabled.");
      if (analytics) void recordWorkspaceOpen(userId);
    } catch { setMessage("Preferences could not be saved. No new consent was confirmed."); }
    finally { setState("ready"); }
  }

  return <section className={tw.card} aria-labelledby="account-preferences-heading">
    <h2 id="account-preferences-heading" className="font-serif text-xl">Privacy and email preferences</h2>
    <p className="mt-2 text-sm text-parchment/70">These choices are optional and do not affect account access. Essential account emails are separate. No research content, notice text, device identifiers or email address is stored in the usage event table.</p>
    {state === "loading" && <StateBox kind="loading">Loading your preferences…</StateBox>}
    {state === "unavailable" && <StateBox kind="error">Preferences are unavailable. No new optional consent has been recorded.</StateBox>}
    {(state === "ready" || state === "saving") && <form onSubmit={save} className="mt-4 space-y-4" aria-busy={state === "saving"}>
      <label className="flex gap-3 text-sm"><input type="checkbox" checked={newsletter} disabled={state === "saving"} onChange={event => setNewsletter(event.target.checked)} /> Send me optional Truth Weaver educational newsletters and product updates when available.</label>
      <label className="flex gap-3 text-sm"><input type="checkbox" checked={analytics} disabled={state === "saving"} onChange={event => setAnalytics(event.target.checked)} /> Allow a daily account activity count to help improve Truth Weaver. Turning this off stops future collection.</label>
      {inboxAnalytics !== null && <label className="flex gap-3 text-sm"><input type="checkbox" checked={inboxAnalytics} disabled={state === "saving"} onChange={event => setInboxAnalytics(event.target.checked)} /> Allow anonymous totals for inquiry creation, updates, and deletion. Inquiry text and identifiers are never included. Turning this off stops future counting.</label>}
      <button className={tw.btn} type="submit" disabled={state === "saving"}>Save preferences</button>
      {message && <p role="status" className="text-sm text-parchment/75">{message}</p>}
    </form>}
  </section>;
}
