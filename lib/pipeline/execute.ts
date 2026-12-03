import { and, desc, eq } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { docEntries } from "@/lib/db/schema";
import type { EmitFn } from "@/lib/events";
import { callMcpTool } from "@/lib/mcp/client";
import { AppendToDocArgs, payloadSha256 } from "@/lib/mcp/contracts";
import { getProposal, latestProposals, markProposal, TOOL_FOR_ACTION } from "@/lib/proposals";

/** The doc entry already written for a run, if any (so the same run is never appended twice). */
async function docEntryForRun(db: Db, runId: string) {
  const [row] = await db
    .select({ id: docEntries.id, externalUrl: docEntries.externalUrl })
    .from(docEntries)
    .where(eq(docEntries.runId, runId))
    .limit(1);
  return row ?? null;
}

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
  if (!proposal || proposal.runId !== opts.runId)
    return { ok: false, error: "Proposal not found for this run" };
  if (proposal.status !== "approved")
    return { ok: false, error: `Proposal is ${proposal.status}, not approved` };
  const current = payloadSha256(proposal.payload);
  if (current !== opts.approvedSha256 || current !== proposal.payloadSha256) {
    await markProposal(opts.db, proposal.id, "failed");
    return { ok: false, error: "Payload changed after approval; refusing to send it" };
  }

  const tool = TOOL_FOR_ACTION[proposal.action];
  // A visitor's Approve may already have added this run's entry to the doc: don't add it twice.
  if (proposal.action === "doc" && (await docEntryForRun(opts.db, opts.runId))) {
    await markProposal(opts.db, proposal.id, "executed");
    await opts.emit("mcp-executor", "mcp.call", {
      tool,
      action: "doc",
      ok: true,
      result: { already_in_doc: true },
    });
    return { ok: true, result: { already_in_doc: true } };
  }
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

export type VisitorAppendResult =
  | { status: "added"; url: string | null }
  | { status: "already"; url: string | null }
  | { status: "unavailable" }
  | { status: "failed"; error: string };

/**
 * A visitor approved a run: add its pulse to the Pulse Log (and the Google Doc) through MCP, but only
 * when it is new. Nothing happens if this run's entry is already there, or if the latest entry has the
 * same pulse. Only the doc entry is written; the email stays a preview for visitors.
 */
export async function appendVisitorPulse(opts: {
  db: Db;
  runId: string;
  baseUrl: string;
  token: string;
}): Promise<VisitorAppendResult> {
  const proposal = (await latestProposals(opts.db, opts.runId)).doc;
  const parsed = AppendToDocArgs.safeParse(proposal?.payload);
  if (!proposal || !parsed.success) return { status: "unavailable" };

  // If this run's entry exists, the doc tool checks the Google Doc and re-adds it only if it's missing.
  const forRun = await docEntryForRun(opts.db, opts.runId);
  if (forRun) return callDocTool(opts, proposal.id, { ...parsed.data, run_id: opts.runId });
  const [latest] = await opts.db
    .select({ entry: docEntries.entry, externalUrl: docEntries.externalUrl })
    .from(docEntries)
    .orderBy(desc(docEntries.createdAt))
    .limit(1);
  const latestPulse = (latest?.entry as { weekly_pulse?: string } | undefined)?.weekly_pulse;
  if (latestPulse && latestPulse.trim() === parsed.data.weekly_pulse.trim())
    return { status: "already", url: latest.externalUrl };

  // A second entry for the same week is allowed here because its pulse differs from the last one.
  const [sameWeek] = await opts.db
    .select({ id: docEntries.id })
    .from(docEntries)
    .where(and(eq(docEntries.weekOf, parsed.data.date), eq(docEntries.allowDuplicate, false)))
    .limit(1);
  return callDocTool(opts, proposal.id, {
    ...parsed.data,
    run_id: opts.runId,
    ...(sameWeek ? { allow_duplicate: true } : {}),
  });
}

async function callDocTool(
  opts: { db: Db; runId: string; baseUrl: string; token: string },
  proposalId: string,
  args: Record<string, unknown>,
): Promise<VisitorAppendResult> {
  const result = await callMcpTool({
    db: opts.db,
    baseUrl: opts.baseUrl,
    token: opts.token,
    runId: opts.runId,
    proposalId,
    tool: "append_to_doc",
    args,
  });
  if (!result.ok) return { status: "failed", error: result.error ?? "The doc could not be updated" };
  const r = (result.result ?? {}) as {
    google_doc_url?: string;
    google_doc_error?: string;
    already_in_doc?: boolean;
  };
  if (r.google_doc_error) return { status: "failed", error: r.google_doc_error };
  return { status: r.already_in_doc ? "already" : "added", url: r.google_doc_url ?? null };
}
