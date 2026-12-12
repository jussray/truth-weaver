import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { lawyerProfileSchema, packetSchema, requireServiceRelease } from "./lawyer-services";
import { z } from "zod";

export const getMyLawyerWorkspace = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    setResponseHeader("Cache-Control", "no-store");
    const [profile, packets, received] = await Promise.all([
      context.supabase.from("tw_lawyer_profiles").select("*").eq("user_id", context.userId).maybeSingle(),
      context.supabase.from("tw_case_prep_requests").select("*").eq("user_id", context.userId).order("created_at", { ascending: false }).limit(50),
      context.supabase.from("tw_case_prep_requests").select("*").neq("user_id", context.userId).in("status", ["sent", "accepted"]).order("created_at", { ascending: false }).limit(50),
    ]);
    if (profile.error || packets.error || received.error) throw new Error("Your private workspace could not be loaded. Try again.");
    return { profile: profile.data, packets: packets.data ?? [], received: received.data ?? [] };
  });
export const saveMyCasePrep = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth]).inputValidator(packetSchema)
  .handler(async ({ context, data }) => {
    setResponseHeader("Cache-Control", "no-store");
    const { id, ...packet } = data;
    const result = id
      ? await context.supabase.from("tw_case_prep_requests").update(packet).eq("id", id).eq("user_id", context.userId).eq("status", "draft").select("*").single()
      : await context.supabase.from("tw_case_prep_requests").insert({ ...packet, user_id: context.userId }).select("*").single();
    if (result.error || !result.data) throw new Error("Your packet could not be saved. Your entries are still here; try again.");
    return result.data;
  });
export const saveMyLawyerProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth]).inputValidator(lawyerProfileSchema)
  .handler(async ({ context, data }) => {
    setResponseHeader("Cache-Control", "no-store");
    const current = await context.supabase.from("tw_lawyer_profiles").select("id").eq("user_id", context.userId).maybeSingle();
    if (current.error) throw new Error("Your profile could not be checked. Try again.");
    const result = current.data
      ? await context.supabase.from("tw_lawyer_profiles").update(data).eq("id", current.data.id).eq("user_id", context.userId).select("*").single()
      : await context.supabase.from("tw_lawyer_profiles").insert({ ...data, user_id: context.userId }).select("*").single();
    if (result.error || !result.data) throw new Error("Your draft profile could not be saved. Nothing was published or charged.");
    return result.data;
  });
export const requestMyLawyerSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ packetId: z.string().uuid(), lawyerProfileId: z.string().uuid(), consent: z.literal(true) }).strict())
  .handler(() => { setResponseHeader("Cache-Control", "no-store"); return requireServiceRelease(); });
