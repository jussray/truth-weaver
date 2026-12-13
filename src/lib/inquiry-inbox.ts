import { supabase } from "@/integrations/supabase/client";

export interface InquiryLead {
  id: string;
  client_name: string;
  contact_email: string | null;
  contact_phone: string | null;
  category: "housing_urgent" | "debt_defense" | "legal_demand" | "contracts" | "general_legal_inquiry";
  jurisdiction: string;
  deadline_date: string | null;
  summary: string;
  urgency: "normal" | "urgent" | "critical";
  status: "new" | "triaged" | "converted" | "dismissed";
  epistemic_status: "ALLEGED_FACT";
  converted_issue_id?: string | null;
  created_at: string;
}

async function ownerId() {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new Error("Sign in to access your inquiries.");
  return data.user.id;
}

export async function loadInquiries(): Promise<InquiryLead[]> {
  const userId = await ownerId();
  const { data, error } = await supabase.from("tw_inquiries").select("*").eq("user_id", userId).neq("category", "partner_lawyer_interest").order("created_at", { ascending: false });
  if (error) throw new Error("Your inquiries could not be loaded. Try again.");
  return (data ?? []) as InquiryLead[];
}

export async function saveInquiry(input: Omit<InquiryLead, "id" | "created_at">): Promise<InquiryLead> {
  const userId = await ownerId();
  const { data, error } = await supabase.from("tw_inquiries").insert({
    client_name: input.client_name, contact_email: input.contact_email,
    contact_phone: input.contact_phone, category: input.category,
    jurisdiction: input.jurisdiction, deadline_date: input.deadline_date,
    summary: input.summary, urgency: input.urgency,
    user_id: userId, status: "new", epistemic_status: "ALLEGED_FACT",
  }).select("*").single();
  if (error || !data) throw new Error("Your inquiry could not be saved. Your entries are still here; try again.");
  return data as InquiryLead;
}

export async function changeInquiry(id: string, patch: Pick<InquiryLead, "status"> & { converted_issue_id?: string }): Promise<InquiryLead> {
  const userId = await ownerId();
  const { data, error } = await supabase.from("tw_inquiries").update(patch).eq("user_id", userId).eq("id", id).select("*").single();
  if (error || !data) throw new Error("The inquiry could not be updated. Try again.");
  return data as InquiryLead;
}

export async function removeInquiry(id: string): Promise<void> {
  const userId = await ownerId();
  const { data, error } = await supabase.from("tw_inquiries").delete().eq("user_id", userId).eq("id", id).select("id").single();
  if (error || !data) throw new Error("The inquiry could not be removed. Try again.");
}
