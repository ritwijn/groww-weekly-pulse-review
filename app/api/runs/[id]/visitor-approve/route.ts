import { z } from "zod";
import { rateLimitKey } from "@/lib/auth/crypto";
import { consumeRateLimit } from "@/lib/auth/rate-limit";
import { db } from "@/lib/db";
import { appBaseUrl, serverEnv } from "@/lib/env";
import { clientIp, isSameOrigin, jsonError } from "@/lib/http";
import { appendVisitorPulse } from "@/lib/pipeline/execute";

/**
 * A visitor approved a run: add its pulse to the Google Doc if it isn't there yet.
 * No admin session needed; same-origin only, rate limited per visitor and overall.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/runs/[id]/visitor-approve">) {
  if (!isSameOrigin(request)) return jsonError(403, "Cross-origin request rejected");
  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) return jsonError(400, "Invalid run id");

  const perVisitor = await consumeRateLimit(rateLimitKey("visitor-approve", clientIp(request)), 5, 60);
  if (!perVisitor.allowed) return jsonError(429, "Too many approvals from this browser. Try again later.");
  const overall = await consumeRateLimit("visitor-approve:all", 50, 24 * 60);
  if (!overall.allowed) return jsonError(429, "The doc has had enough updates today. Try again tomorrow.");

  const result = await appendVisitorPulse({
    db: db(),
    runId: id,
    baseUrl: appBaseUrl(),
    token: serverEnv().MCP_INTERNAL_TOKEN,
  });
  return Response.json(result, { status: result.status === "failed" ? 502 : 200 });
}
