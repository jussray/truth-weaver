import { describe, expect, it, vi } from "vitest";
import { handleSpecialistResearch } from "./specialist-research.server";

const token = "a".repeat(48);
const payload = { schema: "juss/truthweaver-research-request@v1", project: "example", question: "What rules apply?", place: "Pennsylvania", shareWithModel: true };
const observedAt = new Date().toISOString();
const partialResearch = {
  researchStatus: "PARTIAL",
  generatedAt: observedAt,
  continuity: {
    schema: "truth-weaver.continuity.v1",
    fingerprint: "b".repeat(64),
    authority: "EVIDENCE_ONLY",
    authorizing: false,
    freshness: "FRESH",
    createdAt: observedAt,
    predecessor: null,
    staleReason: null,
  },
  authority: { status: "NON-AUTHORIZING" },
};
function request(body: unknown = payload, key = token) {
  return new Request("https://truthweaver.jussco.company/api/internal/legal-research", {
    method: "POST", headers: { authorization: "Bearer " + key, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}
describe("TruthWeaver specialist boundary", () => {
  it("rejects unauthorized requests before invoking the research engine", async () => {
    const research = vi.fn();
    expect((await handleSpecialistResearch(request(payload, "wrong"), token, research)).status).toBe(401);
    expect((await handleSpecialistResearch(request(), undefined, research)).status).toBe(503);
    expect(research).not.toHaveBeenCalled();
  });
  it("requires explicit consent and rejects extra fields", async () => {
    const research = vi.fn();
    expect((await handleSpecialistResearch(request({ ...payload, shareWithModel: false }), token, research)).status).toBe(400);
    expect((await handleSpecialistResearch(request({ ...payload, facts: "private" }), token, research)).status).toBe(400);
    expect(research).not.toHaveBeenCalled();
  });
  it("rejects impossible dates before invoking the research engine", async () => {
    const research = vi.fn(async () => partialResearch);
    const response = await handleSpecialistResearch(request({ ...payload, eventDate: "2026-02-30" }), token, research);
    expect(response.status).toBe(400);
    expect(research).not.toHaveBeenCalled();
  });
  it("returns engine status without converting partial evidence into authorization", async () => {
    const research = vi.fn(async () => partialResearch);
    const response = await handleSpecialistResearch(request(), token, research);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ schema: "juss/truthweaver-research-response@v1", project: "example", authority: "advisory-only", mutationAuthorized: false, research: { researchStatus: "PARTIAL" } });
    expect(research).toHaveBeenCalledWith(expect.objectContaining({ question: payload.question, place: payload.place, facts: "" }));
  });
  it("does not expose engine errors or accept an authorizing result", async () => {
    const research = vi.fn(async () => { throw new Error("secret-marker"); });
    const response = await handleSpecialistResearch(request(), token, research);
    expect(response.status).toBe(502);
    expect(await response.text()).not.toContain("secret-marker");
    expect((await handleSpecialistResearch(request(), token, async () => ({ authority: { status: "AUTHORIZED" } }))).status).toBe(502);
  });
});
