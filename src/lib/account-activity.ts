import { supabase } from "@/integrations/supabase/client";

/** Analytics is optional and never blocks entry. The database rechecks current consent. */
export async function recordWorkspaceOpen(userId: string): Promise<void> {
  try {
    const { data, error } = await supabase.from("tw_account_preferences").select("analytics_opt_in").eq("user_id", userId).maybeSingle();
    if (error || data?.analytics_opt_in !== true) return;
    // The unique database key permits at most one row per account per UTC day.
    await supabase.from("tw_workspace_activity").insert({ user_id: userId });
  } catch { /* Optional analytics must not affect the workspace. */ }
}
