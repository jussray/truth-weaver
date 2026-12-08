import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ from: vi.fn(), select: vi.fn(), eq: vi.fn(), maybeSingle: vi.fn(), insert: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: mocks.from } }));
import { recordWorkspaceOpen } from "./account-activity";

describe("optional workspace activity", () => {
  function setup(data: { analytics_opt_in: boolean } | null, error: unknown = null) {
    vi.resetAllMocks();
    mocks.from.mockImplementation((table: string) => table === "tw_account_preferences" ? { select: mocks.select } : { insert: mocks.insert });
    mocks.select.mockReturnValue({ eq: mocks.eq });
    mocks.eq.mockReturnValue({ maybeSingle: mocks.maybeSingle });
    mocks.maybeSingle.mockResolvedValue({ data, error });
    mocks.insert.mockResolvedValue({ error: null });
  }
  it("never records without affirmative consent", async () => {
    for (const value of [null, { analytics_opt_in: false }]) {
      setup(value);
      await recordWorkspaceOpen("fixture");
      expect(mocks.insert).not.toHaveBeenCalled();
    }
  });
  it("fails closed on a preference error", async () => {
    setup({ analytics_opt_in: true }, new Error("unavailable"));
    await recordWorkspaceOpen("fixture");
    expect(mocks.insert).not.toHaveBeenCalled();
  });
  it("records only the account ID, with no content or client date", async () => {
    setup({ analytics_opt_in: true });
    await recordWorkspaceOpen("fixture");
    expect(mocks.insert).toHaveBeenCalledWith({ user_id: "fixture" });
  });
  it("requires database consent and row ownership, with no public activity read grant", () => {
    const source = readFileSync(new URL("../../supabase/migrations/20261204070000_tw_account_preferences.sql", import.meta.url), "utf8");
    expect(source).toContain("alter table public.tw_workspace_activity enable row level security");
    expect(source).toContain("primary key (user_id, activity_day)");
    expect(source).toContain("(select auth.uid()) = user_id");
    expect(source).toContain("p.analytics_opt_in is true");
    expect(source).toContain("grant insert (user_id) on public.tw_workspace_activity to authenticated");
    expect(source).not.toMatch(/grant select on public\.tw_workspace_activity to (anon|authenticated)/i);
  });
});
