import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { PARTNER_INTEREST_CATEGORY, PARTNER_INTEREST_DAILY_LIMIT, partnerInterestRow, partnerInterestSchema } from "./partner-interest";

const COLUMNS = "id, client_name, contact_email, contact_phone, jurisdiction, summary, status, created_at";

/** Signed-in visitor sends interest; RLS keeps the row owned by them. */
export const submitPartnerInterest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth]).inputValidator(partnerInterestSchema)
  .handler(async ({ context, data }) => {
    setResponseHeader("Cache-Control", "no-store");
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const recent = await context.supabase.from("tw_inquiries").select("id", { count: "exact", head: true })
      .eq("user_id", context.userId).eq("category", PARTNER_INTEREST_CATEGORY).gte("created_at", since);
    if (recent.error) throw new Error("Your interest could not be sent. Try again.");
    if ((recent.count ?? 0) >= PARTNER_INTEREST_DAILY_LIMIT) throw new Error("We already have your interest from today. You can send another update tomorrow.");
    const result = await context.supabase.from("tw_inquiries").insert({ ...partnerInterestRow(data), user_id: context.userId }).select(COLUMNS).single();
    if (result.error || !result.data) throw new Error("Your interest could not be sent. Your entries are still here; try again.");
    return result.data;
  });

/** The signed-in visitor's own submissions, plus the founder inbox when they hold the merchant role. */
export const getPartnerInterestWorkspace = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    setResponseHeader("Cache-Control", "no-store");
    const [mine, role] = await Promise.all([
      context.supabase.from("tw_inquiries").select(COLUMNS).eq("user_id", context.userId).eq("category", PARTNER_INTEREST_CATEGORY).order("created_at", { ascending: false }).limit(10),
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "merchant" }),
    ]);
    if (mine.error) throw new Error("Your submissions could not be loaded. Try again.");
    if (role.data !== true) return { mine: mine.data ?? [], inbox: null };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const inbox = await supabaseAdmin.from("tw_inquiries").select(COLUMNS).eq("category", PARTNER_INTEREST_CATEGORY).order("created_at", { ascending: false }).limit(100);
    if (inbox.error) throw new Error("The partner-interest inbox could not be loaded. Try again.");
    return { mine: mine.data ?? [], inbox: inbox.data ?? [] };
  });
