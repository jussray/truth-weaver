import { z } from "zod";

/** Stored in tw_inquiries under this category so no new table or public write path is needed. */
export const PARTNER_INTEREST_CATEGORY = "partner_lawyer_interest" as const;
export const PARTNER_INTEREST_DAILY_LIMIT = 3;
export const PARTNER_INTEREST_DISCLOSURE =
  "Sending interest is not an application, credential check, partnership, listing or referral agreement. Nothing is published or charged. Truth Weaver never takes a share of legal fees.";

const text = (min: number, max: number) => z.string().trim().min(min).max(max);
export const partnerInterestSchema = z.object({
  full_name: text(2, 160),
  contact_email: z.string().trim().max(254).email(),
  contact_phone: z.string().trim().max(40).regex(/^[0-9+().\-\s]*$/, "Use digits, spaces and + ( ) - only.").optional().default(""),
  firm: z.string().trim().max(200).optional().default(""),
  licensed_jurisdictions: text(2, 240),
  practice_areas: text(2, 1000),
  message: z.string().trim().max(3000).optional().default(""),
  /** Must be true: the person confirms the details are their own. */
  confirm_own_details: z.literal(true),
  /** Hidden honeypot; real visitors leave it empty. */
  website: z.string().max(0).optional().default(""),
}).strict();
export type PartnerInterestInput = z.input<typeof partnerInterestSchema>;
export type PartnerInterest = z.output<typeof partnerInterestSchema>;

/** Builds the tw_inquiries row. Only server code may add user_id. */
export function partnerInterestRow(input: PartnerInterest) {
  const lines = [
    `Partner-lawyer interest (self-reported, not verified)`,
    `Licensed jurisdictions: ${input.licensed_jurisdictions}`,
    `Practice areas: ${input.practice_areas}`,
    input.firm ? `Firm: ${input.firm}` : "",
    input.message ? `Message: ${input.message}` : "",
  ].filter(Boolean);
  return {
    client_name: input.full_name,
    contact_email: input.contact_email,
    contact_phone: input.contact_phone || null,
    category: PARTNER_INTEREST_CATEGORY,
    jurisdiction: input.licensed_jurisdictions.slice(0, 240),
    summary: lines.join("\n").slice(0, 5000),
    urgency: "normal",
    status: "new",
    epistemic_status: "ALLEGED_FACT",
  };
}
