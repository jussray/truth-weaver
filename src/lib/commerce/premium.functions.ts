import { createServerFn } from "@tanstack/react-start";
import { getRequest, setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";

import { noticeAnalyzerInputSchema } from "../notice-analyzer";
import { PREMIUM_CONTEXT_NOTE_MAX_CHARS, PREMIUM_MAX_ROUNDS } from "./premium-entitlement";

const orderIdSchema = z
  .string()
  .regex(/^gid:\/\/shopify\/Order\/[1-9][0-9]*$/, "A valid Shopify order is required.");

function bearerToken(): string | null {
  const authorization = getRequest().headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) return null;
  const token = authorization.slice("Bearer ".length).trim();
  return token && token.length <= 8192 ? token : null;
}

const noStoreHeaders = { "Cache-Control": "no-store" } as const;

/**
 * Premium delivery endpoints. Thin wrappers: every decision lives in the
 * pure orchestration (premium-session.ts) behind bearer validation, owned
 * selection and fresh Shopify proof. Responses never carry storage keys,
 * signed URLs, or provider error bodies.
 */
export const getMyPremiumSession = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ orderId: orderIdSchema }).parse(input))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    const token = bearerToken();
    if (!token) return { state: "unavailable" as const };
    const { getOwnPremiumSession } = await import("./premium.server");
    const session = await getOwnPremiumSession(token, data.orderId);
    return session ? { state: "ready" as const, session } : { state: "unavailable" as const };
  });

export const listMyPremiumEntitlements = createServerFn({ method: "POST" }).handler(async () => {
  setResponseHeader("Cache-Control", "no-store");
  const token = bearerToken();
  if (!token) return { state: "unavailable" as const, entitlements: [] };
  const { listOwnPremiumEntitlements } = await import("./premium.server");
  const entitlements = await listOwnPremiumEntitlements(token).catch(() => null);
  return entitlements === null
    ? { state: "unavailable" as const, entitlements: [] }
    : { state: "ready" as const, entitlements };
});

export const runMyPremiumRound = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({
      orderId: orderIdSchema,
      notice: noticeAnalyzerInputSchema,
      contextNote: z.string().max(PREMIUM_CONTEXT_NOTE_MAX_CHARS).optional(),
    }).parse(input),
  )
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    const token = bearerToken();
    if (!token) return { state: "unavailable" as const };
    const { runPremiumRoundOnServer } = await import("./premium.server");
    return runPremiumRoundOnServer(token, data.orderId, {
      notice: data.notice,
      contextNote: data.contextNote ?? null,
    });
  });

export const refreshMyPremiumConsolidatedReport = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ orderId: orderIdSchema }).parse(input))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    const token = bearerToken();
    if (!token) return { state: "unavailable" as const };
    const { refreshPremiumConsolidatedOnServer } = await import("./premium.server");
    return refreshPremiumConsolidatedOnServer(token, data.orderId);
  });

export const downloadMyPremiumRoundReport = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({
      orderId: orderIdSchema,
      round: z.number().int().min(1).max(PREMIUM_MAX_ROUNDS),
    }).parse(input),
  )
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    const token = bearerToken();
    if (!token) return { state: "not_authenticated" as const };
    const { downloadOwnPremiumRoundReport } = await import("./premium.server");
    const result = await downloadOwnPremiumRoundReport(token, data.orderId, data.round);
    return result.state === "ready"
      ? { ...result, headers: noStoreHeaders }
      : result;
  });

export const downloadMyPremiumConsolidatedReport = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ orderId: orderIdSchema }).parse(input))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    const token = bearerToken();
    if (!token) return { state: "not_authenticated" as const };
    const { downloadOwnPremiumConsolidatedReport } = await import("./premium.server");
    const result = await downloadOwnPremiumConsolidatedReport(token, data.orderId);
    return result.state === "ready"
      ? { ...result, headers: noStoreHeaders }
      : result;
  });
