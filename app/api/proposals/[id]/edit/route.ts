import { z } from "zod";
import { adminMutationGuard } from "@/lib/auth/guard";
import { db } from "@/lib/db";
import { dbEmitter } from "@/lib/events";
import { jsonError } from "@/lib/http";
import { createProposal, getProposal } from "@/lib/proposals";
import { validateEditedPayload } from "@/lib/validate/payloads";

const Body = z.object({ payload: z.record(z.string(), z.unknown()) });

/** Admin edits a pending proposal: re-validated, saved as a new version that must be approved again [AP-3]. */
export async function POST(request: Request, ctx: RouteContext<"/api/proposals/[id]/edit">) {
  const denied = await adminMutationGuard(request);
  if (denied) return denied;
  const { id } = await ctx.params;
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return jsonError(400, "Send { payload: {...} }");

  const proposal = await getProposal(db(), id);
  if (!proposal) return jsonError(404, "Proposal not found");
  if (proposal.status !== "pending") return jsonError(409, `Only pending proposals can be edited (this one is ${proposal.status})`);

  const original = proposal.payload as Record<string, unknown>;
  const edited = { ...body.data.payload, run_id: original.run_id };
  const checked = validateEditedPayload(proposal.action, edited);
  if (!checked.ok) return jsonError(422, checked.error);

  const created = await createProposal(db(), proposal.runId, proposal.action, checked.payload, checked.violations);
  await dbEmitter(db(), proposal.runId)("admin", "approval.requested", {
    action: proposal.action,
    edited: true,
    version: created.version,
    proposal: created.id,
  });
  return Response.json({ ok: true, proposalId: created.id, sha256: created.sha256, version: created.version });
}
