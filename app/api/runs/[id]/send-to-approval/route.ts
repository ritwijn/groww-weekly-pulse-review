import { z } from "zod";
import { adminMutationGuard } from "@/lib/auth/guard";
import { db } from "@/lib/db";
import { jsonError } from "@/lib/http";
import { RescueNotAllowedError, sendToApproval } from "@/lib/runs/rescue";

/** Admin sends a run that stopped at QA to approval, reusing its drafts. */
export async function POST(request: Request, ctx: RouteContext<"/api/runs/[id]/send-to-approval">) {
  const denied = await adminMutationGuard(request);
  if (denied) return denied;
  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) return jsonError(400, "Invalid run id");
  try {
    await sendToApproval(db(), id);
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof RescueNotAllowedError) return jsonError(409, error.message);
    throw error;
  }
}
