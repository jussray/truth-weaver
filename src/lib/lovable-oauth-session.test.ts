import { describe, expect, it, vi } from "vitest";
import { completeLovableSignIn } from "./lovable-oauth-session";

const fresh = { tokens: { access_token: "test-fresh" } };
const session = (access_token = "test-fresh", id = "u1") => ({
  data: { session: { access_token, user: { id } } },
  error: null,
});
const user = (id = "u1") => ({ data: { user: { id } }, error: null });
const run = (
  result: unknown = fresh,
  getSession: Parameters<typeof completeLovableSignIn>[1] = async () => session(),
  getUser: Parameters<typeof completeLovableSignIn>[2] = async () => user(),
) => completeLovableSignIn(async () => result, getSession, getUser);

describe("Lovable OAuth session verification", () => {
  it("fails closed on provider rejection", async () => {
    expect(await completeLovableSignIn(async () => { throw new Error("provider unavailable"); }, async () => session(), async () => user())).toBe("failed");
  });
  it("rejects returned provider errors", async () => {
    expect(await run({ error: new Error("denied") })).toBe("failed");
  });
  it("preserves a real redirect without checking sessions", async () => {
    const read = vi.fn(async () => session());
    const confirm = vi.fn(async () => user());
    expect(await run({ redirected: true }, read, confirm)).toBe("redirected");
    expect(read).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
  });
  it("rejects contradictory redirect and error results", async () => {
    expect(await run({ redirected: true, error: new Error("denied") })).toBe("failed");
  });
  it("rejects a missing provider token", async () => {
    expect(await run({})).toBe("failed");
  });
  it("rejects a stale installed session", async () => {
    expect(await run(fresh, async () => session("test-old"))).toBe("failed");
  });
  it("rejects a mismatched server-confirmed identity", async () => {
    expect(await run(fresh, async () => session(), async () => user("other"))).toBe("failed");
  });
  it("rejects a server verification failure", async () => {
    expect(await run(fresh, async () => session(), async () => { throw new Error("network"); })).toBe("failed");
  });
  it("rejects a returned server error", async () => {
    expect(await run(fresh, async () => session(), async () => ({ data: { user: { id: "u1" } }, error: new Error("invalid") }))).toBe("failed");
  });
  it("accepts only a matching verified provider session", async () => {
    const confirm = vi.fn(async () => user());
    expect(await run(fresh, async () => session(), confirm)).toBe("signed-in");
    expect(confirm).toHaveBeenCalledWith("test-fresh");
  });
});
