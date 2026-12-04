import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getRequest: vi.fn(),
  setResponseHeader: vi.fn(),
}));

// Exercise the real handler callbacks without the transport or provider services.
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const handler = (fn: unknown) => fn;
    return { handler, inputValidator: () => ({ handler }) };
  },
}));
vi.mock("@tanstack/react-start/server", () => mocks);

import * as deepDive from "./deep-dive.functions";
import * as premium from "./premium.functions";

const handlers = { ...deepDive, ...premium };

describe("private paid session HTTP response policy", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getRequest.mockReturnValue(new Request("https://example.invalid"));
  });

  it("covers every exported paid session endpoint", () => {
    expect(Object.keys(handlers)).toHaveLength(12);
  });

  for (const [name, endpoint] of Object.entries(handlers)) {
    it(name + " sets the actual no-store response header before authentication", async () => {
      const invoke = endpoint as unknown as (input: { data: Record<string, never> }) => Promise<unknown>;
      const response = await invoke({ data: {} });
      expect(response).toMatchObject({ state: expect.stringMatching(/^(unavailable|not_authenticated)$/) });
      expect(mocks.setResponseHeader).toHaveBeenCalledWith("Cache-Control", "no-store");
      expect(mocks.setResponseHeader.mock.invocationCallOrder[0]).toBeLessThan(mocks.getRequest.mock.invocationCallOrder[0]);
    });
  }
});
