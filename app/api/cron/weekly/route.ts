import { timingSafeEqual } from "node:crypto";
import { serverEnv } from "@/lib/env";
import { jsonError } from "@/lib/http";

function hasValidCronSecret(request: Request): boolean {
  const header = request.headers.get("authorization") ?? "";
  const expected = Buffer.from(`Bearer ${serverEnv().CRON_SECRET}`);
  const actual = Buffer.from(header);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/**
 * Weekly trigger, called by Vercel Cron (Mondays 09:00 IST; see vercel.json).
 * P1 stub: authenticates and acknowledges. P2 adds collection, P5 starts the workflow.
 */
export async function GET(request: Request) {
  if (!hasValidCronSecret(request)) return jsonError(401, "Unauthorized");
  return Response.json({ ok: true, startedAt: new Date().toISOString(), note: "Workflow not wired yet (P5)" });
}
