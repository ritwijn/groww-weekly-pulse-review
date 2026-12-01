import { timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { serverEnv } from "@/lib/env";
import { jsonError } from "@/lib/http";
import { RunAlreadyActiveError } from "@/lib/runs/lifecycle";
import { startWeeklyRun } from "@/lib/runs/start";

function hasValidCronSecret(request: Request): boolean {
  const header = request.headers.get("authorization") ?? "";
  const expected = Buffer.from(`Bearer ${serverEnv().CRON_SECRET}`);
  const actual = Buffer.from(header);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/** Weekly trigger for Vercel Cron. Not scheduled at the moment (see config/app.ts); runs start from Run now. */
export async function GET(request: Request) {
  if (!hasValidCronSecret(request)) return jsonError(401, "Unauthorized");
  try {
    const runId = await startWeeklyRun(db(), "cron");
    return Response.json({ ok: true, runId });
  } catch (error) {
    if (error instanceof RunAlreadyActiveError) return jsonError(409, error.message);
    return jsonError(500, error instanceof Error ? error.message : "Could not start the run");
  }
}
