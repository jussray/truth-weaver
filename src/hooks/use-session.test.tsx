// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getSession: vi.fn(), onAuthStateChange: vi.fn(), unsubscribe: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: mocks } }));
import { useSession } from "./use-session";

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("VITE_SUPABASE_URL", "https://fixture.invalid");
  vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "fixture-publishable");
  mocks.onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe: mocks.unsubscribe } } });
});
afterEach(() => { cleanup(); vi.unstubAllEnvs(); });

describe("public session discovery", () => {
  it("leaves the public page usable when auth configuration is absent", async () => {
    for (const key of ["VITE_SUPABASE_URL", "VITE_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY"]) vi.stubEnv(key, "");
    const { result } = renderHook(() => useSession());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.user).toBeNull();
    expect(result.current.unavailable).toBe(true);
    expect(mocks.getSession).not.toHaveBeenCalled();
    expect(mocks.onAuthStateChange).not.toHaveBeenCalled();
  });
  it("fails closed on an auth read error", async () => {
    mocks.getSession.mockResolvedValue({ data: { session: { user: { id: "untrusted" } } }, error: new Error("provider failure") });
    const { result } = renderHook(() => useSession());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.user).toBeNull();
    expect(result.current.unavailable).toBe(true);
  });
  it("handles a rejected session promise without an unhandled error", async () => {
    mocks.getSession.mockRejectedValue(new Error("transport"));
    const { result } = renderHook(() => useSession());
    await waitFor(() => expect(result.current.unavailable).toBe(true));
    expect(result.current.user).toBeNull();
  });
  it("does not restore an earlier session after a newer sign-out", async () => {
    let resolveRead: (value: unknown) => void = () => {};
    mocks.getSession.mockReturnValue(new Promise(resolve => { resolveRead = resolve; }));
    const { result, unmount } = renderHook(() => useSession());
    const callback = mocks.onAuthStateChange.mock.calls[0]?.[0];
    expect(callback).toBeTypeOf("function");
    await act(async () => {
      callback("SIGNED_OUT", null);
      resolveRead({ data: { session: { user: { id: "stale" } } }, error: null });
    });
    expect(result.current.user).toBeNull();
    expect(result.current.loading).toBe(false);
    unmount();
    expect(mocks.unsubscribe).toHaveBeenCalledOnce();
  });
});
