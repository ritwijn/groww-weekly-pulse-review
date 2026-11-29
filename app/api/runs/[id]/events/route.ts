import { z } from "zod";
import { db } from "@/lib/db";
import { readEvents } from "@/lib/events";
import { jsonError } from "@/lib/http";
import { getRun } from "@/lib/runs/lifecycle";

const ACTIVE = new Set(["QUEUED", "COLLECTING", "ANALYZING", "WRITING", "REVIEWING", "PUBLISHING"]);

/** Polling endpoint for the live workflow view [AG-5]. Public, read-only. */
export async function GET(request: Request, ctx: RouteContext<"/api/runs/[id]/events">) {
  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) return jsonError(400, "Invalid run id");
  const after = Number(new URL(request.url).searchParams.get("after") ?? 0) || 0;
  const run = await getRun(db(), id);
  if (!run) return jsonError(404, "Run not found");
  const events = await readEvents(db(), id, after);
  return Response.json(
    { state: run.state, active: ACTIVE.has(run.state), events },
    { headers: { "Cache-Control": "no-store" } },
  );
}
