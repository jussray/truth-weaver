import { beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ getUser: vi.fn(), from: vi.fn(), select: vi.fn(), eq: vi.fn(), neq: vi.fn(), order: vi.fn(), insert: vi.fn(), update: vi.fn(), delete: vi.fn(), single: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { getUser: m.getUser }, from: m.from } }));
import { loadInquiries, saveInquiry, changeInquiry, removeInquiry } from "./inquiry-inbox";
const input = { client_name: "Test inquiry", contact_email: null, contact_phone: null, category: "contracts" as const, jurisdiction: "Pennsylvania", deadline_date: null, summary: "Test only", urgency: "normal" as const, status: "new" as const, epistemic_status: "ALLEGED_FACT" as const };
beforeEach(() => {
  vi.resetAllMocks();
  m.getUser.mockResolvedValue({ data: { user: { id: "owner" } }, error: null });
  const chain = { select: m.select, eq: m.eq, neq: m.neq, order: m.order, insert: m.insert, update: m.update, delete: m.delete, single: m.single };
  for (const fn of [m.from, m.select, m.eq, m.neq, m.insert, m.update, m.delete]) fn.mockReturnValue(chain);
  m.order.mockResolvedValue({ data: [], error: null });
  m.single.mockResolvedValue({ data: { ...input, id: "database-id", created_at: "2026-12-10", user_id: "owner" }, error: null });
});
describe("owned persistent inquiry inbox", () => {
  it("requires a verified session before any database operation", async () => {
    m.getUser.mockResolvedValue({ data: { user: null }, error: null });
    for (const operation of [() => loadInquiries(), () => saveInquiry(input), () => changeInquiry("id", { status: "triaged" }), () => removeInquiry("id")]) await expect(operation()).rejects.toThrow("Sign in");
    expect(m.from).not.toHaveBeenCalled();
  });
  it("reads only the session owner's records and keeps an empty inbox empty", async () => {
    await expect(loadInquiries()).resolves.toEqual([]);
    expect(m.eq).toHaveBeenCalledWith("user_id", "owner");
    expect(m.neq).toHaveBeenCalledWith("category", "partner_lawyer_interest");
  });
  it("creates with server-generated IDs and verified ownership, never caller-supplied authority", async () => {
    const result = await saveInquiry({ ...input, status: "converted" });
    expect(result.id).toBe("database-id");
    expect(m.insert).toHaveBeenCalledWith({ ...input, user_id: "owner" });
    expect(m.insert.mock.calls[0]?.[0]).not.toHaveProperty("id");
  });
  it("failed saves cannot produce a successful or local-only record", async () => {
    m.single.mockResolvedValue({ data: null, error: { message: "denied" } });
    await expect(saveInquiry(input)).rejects.toThrow("could not be saved");
  });
  it("updates only the owned selected record", async () => {
    await changeInquiry("database-id", { status: "triaged" });
    expect(m.eq).toHaveBeenCalledWith("user_id", "owner");
    expect(m.eq).toHaveBeenCalledWith("id", "database-id");
    expect(m.update).toHaveBeenCalledWith({ status: "triaged" });
  });
  it("deletes only the owned selected record and requires confirmation from the database", async () => {
    await removeInquiry("database-id");
    expect(m.eq).toHaveBeenCalledWith("user_id", "owner");
    expect(m.eq).toHaveBeenCalledWith("id", "database-id");
    m.single.mockResolvedValue({ data: null, error: null });
    await expect(removeInquiry("other-id")).rejects.toThrow("could not be removed");
  });
  it("read errors stay errors rather than fabricated inquiry data", async () => {
    m.order.mockResolvedValue({ data: null, error: { message: "offline" } });
    await expect(loadInquiries()).rejects.toThrow("could not be loaded");
  });
});
