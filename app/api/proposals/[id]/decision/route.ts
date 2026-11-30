import { resumeHook } from "workflow/api";
import { z } from "zod";
import { adminMutationGuard } from "@/lib/auth/guard";
import { db } from "@/lib/db";
import { dbEmitter } from "@/lib/events";
import { jsonError } from "@/lib/http";
import { getProposal, recordDecision } from "@/lib/proposals";
import { approvalToken, type ApprovalDecision } from "@/workflows/weekly-run";

const Body = z.object({
  decision: z.enum(["approved", "rejected"]),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  allowDuplicate: z.boolean().optional(),
});

/**
 * Admin approves or rejects one proposed MCP action [AP-1..6]. The decision is bound to the
 * payload fingerprint the admin saw; the paused workflow is resumed with it, and the MCP call
 * itself happens in the workflow's execute step.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/proposals/[id]/decision">) {
  const denied = await adminMutationGuard(request);
  if (denied) return denied;
  const { id } = await ctx.params;
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return jsonError(400, "Invalid decision");

  const proposal = await getProposal(db(), id);
  if (!proposal) return jsonError(404, "Proposal not found");
  // "approved" again is allowed only as a retry after a failed MCP call.
  const retry = proposal.status === "approved" && body.data.decision === "approved";
  if (proposal.status !== "pending" && !retry) return jsonError(409, `This proposal is already ${proposal.status}`);
  if (body.data.sha256 !== proposal.payloadSha256) {
    return jsonError(409, "The payload changed since you loaded the page. Reload and review it again.");
  }
  if (proposal.validation && Array.isArray(proposal.validation) && proposal.validation.length > 0 && body.data.decision === "approved") {
    return jsonError(422, "This proposal has failing checks. Edit it until the checks pass, or reject it.");
  }

  await recordDecision(db(), id, body.data.decision, proposal.payloadSha256, { allowDuplicate: body.data.allowDuplicate });
  await dbEmitter(db(), proposal.runId)("admin", "approval.decided", {
    action: proposal.action,
    decision: body.data.decision,
    version: proposal.version,
    sha256: proposal.payloadSha256,
  });
  const payload: ApprovalDecision = { proposalId: id, decision: body.data.decision, sha256: proposal.payloadSha256 };
  try {
    await resumeHook(approvalToken(proposal.runId, proposal.action), payload);
  } catch {
    return jsonError(410, "This run is no longer waiting for a decision on that action.");
  }
  return Response.json({ ok: true });
}
