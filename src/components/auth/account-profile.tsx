import { useEffect, useState } from "react";
import { StateBox, tw } from "@/components/counsel/page";
import { supabase } from "@/integrations/supabase/client";
import { normalizeProfile } from "@/lib/account-profile";
import { profileClient } from "@/lib/account-profile-client";

export function AccountProfile({ userId }: { userId: string }) {
  const [name, setName] = useState("");
  const [avatar, setAvatar] = useState("");
  const [savedAvatar, setSavedAvatar] = useState<string | null>(null);
  const [failedAvatar, setFailedAvatar] = useState<string | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "saving" | "unavailable">("loading");
  const [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const { data, error } = await profileClient.from("profiles").select("display_name,avatar_url").eq("id", userId).maybeSingle();
        if (!active) return;
        if (error) throw error;
        setName(data?.display_name ?? "");
        setAvatar(data?.avatar_url ?? "");
        setSavedAvatar(data?.avatar_url ?? null);
        setFailedAvatar(null);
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
      const profile = normalizeProfile(name, avatar);
      const { data: identity, error: authError } = await supabase.auth.getUser();
      if (authError || identity.user?.id !== userId) throw new Error("Your account could not be verified. Sign in again.");
      const { data, error } = await profileClient.from("profiles").upsert({ id: identity.user.id, ...profile, updated_at: new Date().toISOString() }, { onConflict: "id" }).select("display_name,avatar_url").single();
      if (error || !data) throw new Error("Your profile could not be saved. Please try again.");
      setName(data.display_name); setAvatar(data.avatar_url ?? ""); setSavedAvatar(data.avatar_url);
      setFailedAvatar(null);
      setMessage("Your profile was saved.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Your profile could not be saved."); }
    finally { setState("ready"); }
  }

  return <section className={tw.card} aria-labelledby="account-profile-heading">
    <h2 id="account-profile-heading" className="font-serif text-xl">Private profile</h2>
    <p className="mt-2 text-sm text-parchment/70">Your display name and avatar are visible only in your account. They do not change your access or permissions.</p>
    {state === "loading" && <StateBox kind="loading">Loading your profile…</StateBox>}
    {state === "unavailable" && <StateBox kind="error">Your profile is unavailable. No changes have been saved.</StateBox>}
    {(state === "ready" || state === "saving") && <form onSubmit={save} className="mt-4 space-y-4" aria-busy={state === "saving"}>
      {savedAvatar && failedAvatar !== savedAvatar && <img key={savedAvatar} src={savedAvatar} alt="Your avatar" width={64} height={64} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailedAvatar(savedAvatar)} className="size-16 rounded-full object-cover" />}
      {savedAvatar && failedAvatar === savedAvatar && <p role="status" className="text-sm text-parchment/70">Your avatar image could not load. Your saved profile is unchanged; try another image link.</p>}
      <label className="block space-y-1"><span className={tw.label}>Display name</span><input className={tw.input} maxLength={80} value={name} disabled={state === "saving"} onChange={event => setName(event.target.value)} autoComplete="nickname" /></label>
      <label className="block space-y-1"><span className={tw.label}>Avatar image link (optional)</span><input className={tw.input} type="url" value={avatar} disabled={state === "saving"} onChange={event => setAvatar(event.target.value)} aria-describedby="avatar-privacy" /></label>
      <p id="avatar-privacy" className="text-sm text-parchment/70">Use a public HTTPS image link. Loading it contacts the image host. Leave it blank to remove your avatar.</p>
      <button className={tw.btn} type="submit" disabled={state === "saving"}>Save profile</button>
      {message && <p role="status" className="text-sm text-parchment/75">{message}</p>}
    </form>}
  </section>;
}