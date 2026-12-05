import "./lib/error-capture";

import { releaseIdentityResponse, resolveVersionEnv } from "./lib/release-identity";
import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";
import { SPECIALIST_RESEARCH_PATH, handleSpecialistResearch } from "./lib/specialist-research.server";
import { LOVABLE_CALLBACK_PATH, handleLovableOauthCallback } from "./lib/lovable-oauth-callback";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      if (new URL(request.url).pathname === "/version") return releaseIdentityResponse(request, resolveVersionEnv(request, env));
      if (new URL(request.url).pathname === LOVABLE_CALLBACK_PATH) return handleLovableOauthCallback(request);
      if (new URL(request.url).pathname === SPECIALIST_RESEARCH_PATH) {
        const bindings = env && typeof env === "object" ? env as Record<string, unknown> : {};
        const token = typeof bindings["TRUTHWEAVER_FCR_SERVICE_TOKEN"] === "string" ? bindings["TRUTHWEAVER_FCR_SERVICE_TOKEN"] as string : process.env["TRUTHWEAVER_FCR_SERVICE_TOKEN"];
        return handleSpecialistResearch(request, token, async (input) => {
          const { researchLegalSituationOnServer } = await import("./lib/legal-navigator.server");
          return researchLegalSituationOnServer(input);
        });
      }
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      return await normalizeCatastrophicSsrResponse(response);
    } catch (error) {
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
