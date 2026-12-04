import { timingSafeEqual } from "node:crypto";
import { legalNavigatorInputSchema, type LegalNavigatorInput } from "./legal-navigator";

export const SPECIALIST_RESEARCH_PATH = "/api/internal/legal-research";
type Research = (input: LegalNavigatorInput) => Promise<unknown>;
const allowed = new Set(["schema", "project", "question", "place", "eventDate", "asOfDate", "shareWithModel"]);
const states = new Set(["VERIFIED_SOURCES", "PARTIAL", "JURISDICTION UNKNOWN", "LIVE_RETRIEVAL_UNAVAILABLE"]);
function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}
function deny(error: string, status: number) {
  return json({ error, authority: "advisory-only", mutationAuthorized: false }, status);
}
function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}
async function readBounded(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) throw new Error("empty");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0, raw = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 8192) throw new Error("oversize");
      raw += decoder.decode(value, { stream: true });
    }
    return JSON.parse(raw + decoder.decode());
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
export async function handleSpecialistResearch(request: Request, token: string | undefined, research: Research): Promise<Response> {
  if (request.method !== "POST") return deny("method_not_allowed", 405);
  if (!token || !/^[A-Za-z0-9_-]{32,128}$/.test(token)) return deny("specialist_not_configured", 503);
  const presented = request.headers.get("authorization") ?? "";
  const expected = "Bearer " + token;
  const receivedBytes = Buffer.from(presented, "utf8"), expectedBytes = Buffer.from(expected, "utf8");
  if (receivedBytes.length !== expectedBytes.length || !timingSafeEqual(receivedBytes, expectedBytes)) return deny("unauthorized", 401);
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) return deny("invalid_input", 400);
  let body: Record<string, unknown> | null;
  try { body = record(await readBounded(request)); } catch { return deny("invalid_input", 400); }
  if (!body || Object.keys(body).some((key) => !allowed.has(key)) || body["schema"] !== "juss/truthweaver-research-request@v1" ||
      typeof body["project"] !== "string" || !/^[a-z0-9][a-z0-9-]{0,79}$/.test(body["project"]) || body["shareWithModel"] !== true) return deny("invalid_input_or_consent", 400);
  const validDate = (value: unknown) => {
    if (value === undefined) return true;
    if (typeof value !== "string" || !/^\\d{4}-\\d{2}-\\d{2}$/.test(value)) return false;
    const parsed = new Date(value + "T00:00:00.000Z");
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  };
  if (!validDate(body["eventDate"]) || !validDate(body["asOfDate"])) return deny("invalid_input", 400);
  const parsed = legalNavigatorInputSchema.safeParse({
    question: body["question"], place: body["place"],
    eventDate: body["eventDate"], asOfDate: body["asOfDate"], facts: "",
  });
  if (!parsed.success) return deny("invalid_input", 400);
  try {
    const result = await research(parsed.data);
    const data = record(result);
    const marker = record(data?.["continuity"]);
    const generatedAt = typeof data?.["generatedAt"] === "string" ? data["generatedAt"] : "";
    const observedAt = typeof marker?.["createdAt"] === "string" ? marker["createdAt"] : "";
    const generatedTime = Date.parse(generatedAt);
    const observedTime = Date.parse(observedAt);
    const validMarker = marker?.["schema"] === "truth-weaver.continuity.v1"
      && marker["authority"] === "EVIDENCE_ONLY"
      && marker["authorizing"] === false
      && typeof marker["fingerprint"] === "string"
      && /^[a-f0-9]{64}$/.test(marker["fingerprint"])
      && !/^0+$/.test(marker["fingerprint"])
      && ["FRESH", "STALE", "UNBOUND"].includes(String(marker["freshness"]))
      && Number.isFinite(generatedTime) && Number.isFinite(observedTime)
      && new Date(generatedTime).toISOString() === generatedAt
      && new Date(observedTime).toISOString() === observedAt
      && observedTime <= generatedTime && generatedTime <= Date.now() + 60_000;
    if (!data || typeof data["researchStatus"] !== "string" || !states.has(data["researchStatus"]) ||
        record(data["authority"])?.["status"] !== "NON-AUTHORIZING" || !validMarker)
      return deny("invalid_engine_response", 502);
    return json({
      schema: "juss/truthweaver-research-response@v1",
      project: body["project"],
      authority: "advisory-only",
      mutationAuthorized: false,
      research: result,
    });
  } catch { return deny("research_unavailable", 502); }
}
