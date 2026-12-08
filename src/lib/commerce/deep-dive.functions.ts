import { createServerFn } from "@tanstack/react-start";
import { getRequest, setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";

import { noticeAnalyzerInputSchema } from "../notice-analyzer";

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
 * Deep Dive delivery endpoints. Thin wrappers: every decision lives in the
 * pure orchestration (deep-dive-session.ts) behind bearer validation, owned
 * selection and fresh Shopify proof. Responses never carry storage keys,
 * signed URLs, or provider error bodies.
 */
export const getMyDeepDiveSession = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ orderId: orderIdSchema }).parse(input))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    const token = bearerToken();
    if (!token) return { state: "unavailable" as const };
    const { getOwnDeepDiveSession } = await import("./deep-dive.server");
    const session = await getOwnDeepDiveSession(token, data.orderId);
    return session ? { state: "ready" as const, session } : { state: "unavailable" as const };
  });

export const listMyDeepDiveEntitlements = createServerFn({ method: "POST" }).handler(async () => {
  setResponseHeader("Cache-Control", "no-store");
  const token = bearerToken();
  if (!token) return { state: "unavailable" as const, entitlements: [] };
  const { listOwnDeepDiveEntitlements } = await import("./deep-dive.server");
  const entitlements = await listOwnDeepDiveEntitlements(token).catch(() => null);
  return entitlements === null
    ? { state: "unavailable" as const, entitlements: [] }
    : { state: "ready" as const, entitlements };
});

export const prepareMyDeepDiveReport = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({ orderId: orderIdSchema, notice: noticeAnalyzerInputSchema }).parse(input),
  )
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    const token = bearerToken();
    if (!token) return { state: "unavailable" as const };
    const { prepareDeepDiveReportOnServer } = await import("./deep-dive.server");
    return prepareDeepDiveReportOnServer(token, data.orderId, data.notice);
  });

export const askMyDeepDiveFollowUp = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({
      orderId: orderIdSchema,
      question: z.string().min(3).max(1000),
    }).parse(input),
  )
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    const token = bearerToken();
    if (!token) return { state: "unavailable" as const };
    const { askDeepDiveFollowUpOnServer } = await import("./deep-dive.server");
    return askDeepDiveFollowUpOnServer(token, data.orderId, data.question);
  });

export const refreshMyDeepDiveReport = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ orderId: orderIdSchema }).parse(input))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    const token = bearerToken();
    if (!token) return { state: "unavailable" as const };
    const { refreshDeepDiveReportOnServer } = await import("./deep-dive.server");
    return refreshDeepDiveReportOnServer(token, data.orderId);
  });

export const downloadMyDeepDiveReport = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ orderId: orderIdSchema }).parse(input))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    const token = bearerToken();
    if (!token) return { state: "not_authenticated" as const };
    const { downloadOwnDeepDiveReport } = await import("./deep-dive.server");
    const result = await downloadOwnDeepDiveReport(token, data.orderId);
    return result.state === "ready"
      ? { ...result, headers: noStoreHeaders }
      : result;
  });
