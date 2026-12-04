import { noticeAnalyzerInputSchema } from "../notice-analyzer";
import { SNAPSHOT_MAX_BYTES } from "./snapshot-report-access";
import { DEEP_DIVE_REPORT_HEADER } from "./deep-dive-report";
import { PREMIUM_REPORT_HEADER, PREMIUM_CONSOLIDATED_HEADER } from "./premium-report";

export type PaidNoticeKind = "deepDive" | "premium";
export type PaidNoticeSelection = { kind: PaidNoticeKind; orderId: string };

export function eligibleNoticeOrders(rows: readonly { orderId: string; revoked: boolean; expiresAt: string | null }[], now = Date.now()) {
  return rows.filter(row => /^gid:\/\/shopify\/Order\/[1-9][0-9]*$/.test(row.orderId) && !row.revoked &&
    (row.expiresAt === null || (Number.isFinite(Date.parse(row.expiresAt)) && Date.parse(row.expiresAt) > now)));
}

export function parsePaidNoticeForm(form: FormData) {
  if (form.get("consent") !== "on") return null;
  const fields = ["noticeText", "jurisdictionType", "jurisdictionDetail", "documentTitle", "documentType", "issuer", "receivedDate"] as const;
  const result = noticeAnalyzerInputSchema.safeParse(Object.fromEntries(fields.map(key => [key, form.get(key) ?? ""])));
  return result.success ? result.data : null;
}

export function decodePaidNoticeExport(payload: { base64: string; mediaType: string }, kind: PaidNoticeKind, consolidated = false): Uint8Array<ArrayBuffer> | null {
  if (payload.mediaType !== "text/plain;charset=utf-8" || payload.base64.length > Math.ceil(SNAPSHOT_MAX_BYTES / 3) * 4) return null;
  try {
    const binary = atob(payload.base64);
    if (!binary.length || binary.length > SNAPSHOT_MAX_BYTES) return null;
    const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    const header = kind === "deepDive" ? DEEP_DIVE_REPORT_HEADER : consolidated ? PREMIUM_CONSOLIDATED_HEADER : PREMIUM_REPORT_HEADER;
    return text.startsWith(header + "\n") ? bytes : null;
  } catch { return null; }
}
