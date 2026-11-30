import { appConfig } from "@/config/app";
import { requireAdmin, UnauthorizedError } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { isSameOrigin, jsonError } from "@/lib/http";
import { MissingProviderKeyError } from "@/lib/llm/models";
import { manualRunsToday, RunAlreadyActiveError } from "@/lib/runs/lifecycle";
import { startWeeklyRun } from "@/lib/runs/start";

/** "Run now" (admin only, capped per day) [RC-2]. */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return jsonError(403, "Cross-origin request rejected");
  try {
    await requireAdmin();
  } catch (error) {
    if (error instanceof UnauthorizedError) return jsonError(401, error.message);
    throw error;
  }
  if ((await manualRunsToday(db())) >= appConfig.limits.manualRunsPerDay) {
    return jsonError(429, `Manual runs are limited to ${appConfig.limits.manualRunsPerDay} per day to keep LLM costs predictable. Failed runs don't count.`);
  }
  try {
    const runId = await startWeeklyRun(db(), "manual");
    return Response.json({ ok: true, runId });
  } catch (error) {
    if (error instanceof RunAlreadyActiveError) return jsonError(409, error.message);
    if (error instanceof MissingProviderKeyError) return jsonError(503, error.message);
    throw error;
  }
}
