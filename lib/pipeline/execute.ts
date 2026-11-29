import type { Db } from "@/lib/db/client";
import type { EmitFn } from "@/lib/events";
import { callMcpTool } from "@/lib/mcp/client";
import { payloadSha256 } from "@/lib/mcp/contracts";
import { getProposal, markProposal, TOOL_FOR_ACTION } from "@/lib/proposals";

export interface ExecuteResult {
  ok: boolean;
  error?: string;
  result?: unknown;
}

/**
 * Performs one approved action through MCP. Refuses unless the proposal is approved and its
 * payload still hashes to what was approved, so what was approved is exactly what is sent [ADR-4].
 */
export async function executeApprovedProposal(opts: {
  db: Db;
  emit: EmitFn;
  runId: string;
  proposalId: string;
  approvedSha256: string;
  baseUrl: string;
  token: string;
}): Promise<ExecuteResult> {
  const proposal = await getProposal(opts.db, opts.proposalId);
  if (!proposal || proposal.runId !== opts.runId) return { ok: false, error: "Proposal not found for this run" };
  if (proposal.status !== "approved") return { ok: false, error: `Proposal is ${proposal.status}, not approved` };
  const current = payloadSha256(proposal.payload);
  if (current !== opts.approvedSha256 || current !== proposal.payloadSha256) {
    await markProposal(opts.db, proposal.id, "failed");
    return { ok: false, error: "Payload changed after approval; refusing to send it" };
  }

  const tool = TOOL_FOR_ACTION[proposal.action];
  const args = {
    ...(proposal.payload as Record<string, unknown>),
    ...(proposal.action === "doc" && proposal.allowDuplicate ? { allow_duplicate: true } : {}),
  };
  const result = await callMcpTool({
    db: opts.db,
    baseUrl: opts.baseUrl,
    token: opts.token,
    runId: opts.runId,
    proposalId: proposal.id,
    tool,
    args,
  });
  await markProposal(opts.db, proposal.id, result.ok ? "executed" : "approved");
  await opts.emit("mcp-executor", "mcp.call", {
    tool,
    action: proposal.action,
    ok: result.ok,
    ...(result.error ? { error: result.error } : { result: result.result }),
  });
  return result;
}

