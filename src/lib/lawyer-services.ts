import { z } from "zod";
import type { NoticeAnalyzerInput, NoticeAnalyzerResult } from "./notice-analyzer";

/** Draft proposals, never billing or legal authorization. */
export const LAWYER_SERVICES = {
  listing: { sku: "TW-LAWYER-LISTING", priceUsd: 99, interval: "month", status: "draft", mode: "sandbox" },
  casePrep: { sku: "TW-CASE-PREP", priceUsd: 20, interval: "session", status: "draft", mode: "sandbox" },
  liveCharging: false,
  feeSharing: false,
} as const;
export const SERVICE_DISCLOSURE = "Case Prep is Truth Weaver's separate fee for organizing your timeline, document list and questions. It is not the lawyer's fee, legal advice or a referral recommendation. You choose the lawyer. Pay that lawyer directly under their own agreement; Truth Weaver never collects their fee or takes a percentage. A request does not create a lawyer–client relationship or guarantee a session.";
const text = (max: number) => z.string().trim().min(1).max(max);
export const packetSchema = z.object({
  id: z.string().uuid().optional(), title: text(200), jurisdiction: text(240),
  timeline: z.string().max(10000), documents: z.string().max(6000),
  questions: z.string().max(6000), goal: z.string().max(3000),
}).strict();
export type PacketInput = z.infer<typeof packetSchema>;
export const emptyPacket: PacketInput = { title: "", jurisdiction: "", timeline: "", documents: "", questions: "", goal: "" };
export const lawyerProfileSchema = z.object({
  display_name: text(160), jurisdiction: text(240), practice_areas: text(1000),
  scope: text(2000), exclusions: text(2000), session_price_cents: z.number().int().min(0).max(10000000),
  payment_url: z.string().max(2048).url().refine((value) => {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  }, "Use a secure direct payment link without embedded credentials."),
}).strict();
export type LawyerProfileInput = z.infer<typeof lawyerProfileSchema>;
export function packetFromNotice(input: NoticeAnalyzerInput, result: NoticeAnalyzerResult): PacketInput {
  return packetSchema.parse({
    title: (input.documentTitle || "Notice intake packet").slice(0,200),
    jurisdiction: (input.jurisdictionDetail || input.jurisdictionType || "Jurisdiction needs checking").slice(0,240),
    timeline: result.criticalDeadlines.map(d => `${d.date ?? "No exact date"}: ${d.label} (from notice; not verified)`).join("\n").slice(0,10000),
    documents: "The notice\nEnvelope or original email\nContract, lease or agreement\nReceipts and payment records\nLetters, emails and messages\nPhotos",
    questions: result.questionsForCounsel.join("\n").slice(0,6000), goal: "",
  });
}
/** No checkbox, jurisdiction name or provider test can release this launch. */
export function requireServiceRelease(): never {
  throw new Error("Session requests and charging are on hold until the founder and a partner lawyer approve the launch. Your packet has not been sent and no payment was taken.");
}
export function feeShareDecision(_jurisdiction: string) {
  return { allowed: false as const, reason: "No jurisdiction-specific authorization has been approved. Fee sharing is disabled." };
}
