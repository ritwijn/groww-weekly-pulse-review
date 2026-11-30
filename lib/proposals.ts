import { and, desc, eq, max } from "drizzle-orm";
import { appConfig } from "@/config/app";
import type { Db } from "@/lib/db/client";
import { approvals, proposals } from "@/lib/db/schema";
import { AppendToDocArgs, CreateEmailDraftArgs, payloadSha256 } from "@/lib/mcp/contracts";
import type { FeeExplainer, Insights, Violation } from "@/lib/schemas";

export type ProposalAction = "doc" | "email";
export const TOOL_FOR_ACTION = { doc: "append_to_doc", email: "create_email_draft" } as const;

export function buildDocArgs(insights: Insights, pulseMarkdown: string, explainer: FeeExplainer, runId: string): AppendToDocArgs {
  const labels = new Map(insights.themes.map((t) => [t.id, t.label]));
  return {
    date: insights.run_date,
    top_themes: insights.top_themes.map((id) => labels.get(id) ?? id),
    weekly_pulse: pulseMarkdown,
    identified_fee_issue: `${explainer.fee_name}: ${insights.fee_issue.confusion_summary}`,
    explanation_bullets: explainer.bullets,
    source_links: explainer.source_urls,
    run_id: runId,
  };
}

/** Problems that would make the MCP server reject this payload, as approval-blocking checks. */
export function contractViolations(action: ProposalAction, payload: unknown): Violation[] {
  const parsed = (action === "doc" ? AppendToDocArgs : CreateEmailDraftArgs).safeParse(payload);
  if (parsed.success) return [];
  return parsed.error.issues.map((i) => ({
    check: "mcp_contract",
    target: action === "doc" ? ("explainer" as const) : ("pulse" as const),
    message: `${i.path.join(".") || "payload"}: ${i.message}`,
  }));
}

export function emailSubject(weekOf: string): string {
  return `Weekly Product Pulse + Customer Clarification — Week of ${weekOf}`;
}

/** The email body is assembled by code; the Publisher only contributes the one-line intro [MCP-5]. */
export function buildEmailArgs(
  insights: Insights,
  pulseMarkdown: string,
  explainerMarkdown: string,
  intro: string,
  runId: string,
): CreateEmailDraftArgs {
  const pulseBody = pulseMarkdown.replace(/^# .*\n+/, "");
  const body = [
    "Hi team,",
    "",
    intro.trim(),
    "",
    "## Weekly Product Pulse",
    "",
    pulseBody,
    "",
    "---",
    "",
    `## Support Snippet: ${insights.fee_issue.fee_name}`,
    "_Reusable explanation for support replies. Facts are from the cited official sources._",
    "",
    explainerMarkdown.replace(/^### .*\n/, ""),
    "",
  ].join("\n");
  return {
    to: [...appConfig.email.placeholderRecipients],
    subject: emailSubject(insights.run_date),
    body_markdown: body,
    run_id: runId,
  };
}

/** Creates a new proposal version and supersedes any earlier pending version for the same action. */
export async function createProposal(
  db: Db,
  runId: string,
  action: ProposalAction,
  payload: AppendToDocArgs | CreateEmailDraftArgs,
  validation: Violation[],
): Promise<{ id: string; version: number; sha256: string }> {
  const [row] = await db
    .select({ v: max(proposals.version) })
    .from(proposals)
    .where(and(eq(proposals.runId, runId), eq(proposals.action, action)));
  const version = (row?.v ?? 0) + 1;
  await db
    .update(proposals)
    .set({ status: "superseded" })
    .where(and(eq(proposals.runId, runId), eq(proposals.action, action), eq(proposals.status, "pending")));
  const sha256 = payloadSha256(payload);
  // Every version must match the MCP tool's input schema, or it can't be approved.
  const checks = [...validation, ...contractViolations(action, payload)];
  const [created] = await db
    .insert(proposals)
    .values({ runId, action, version, payload, payloadSha256: sha256, validation: checks })
    .returning({ id: proposals.id });
  return { id: created.id, version, sha256 };
}

export async function latestProposals(db: Db, runId: string) {
  const rows = await db.select().from(proposals).where(eq(proposals.runId, runId)).orderBy(desc(proposals.version));
  const latest: Partial<Record<ProposalAction, (typeof rows)[number]>> = {};
  for (const r of rows) latest[r.action] ??= r;
  return latest;
}

export async function getProposal(db: Db, proposalId: string) {
  const [row] = await db.select().from(proposals).where(eq(proposals.id, proposalId));
  return row ?? null;
}

export async function recordDecision(
  db: Db,
  proposalId: string,
  decision: "approved" | "rejected",
  sha256: string,
  opts: { allowDuplicate?: boolean } = {},
): Promise<void> {
  await db.insert(approvals).values({ proposalId, decision, payloadSha256: sha256 });
  await db
    .update(proposals)
    .set({ status: decision, ...(opts.allowDuplicate !== undefined ? { allowDuplicate: opts.allowDuplicate } : {}) })
    .where(eq(proposals.id, proposalId));
}

export async function markProposal(db: Db, proposalId: string, status: "executed" | "failed" | "approved"): Promise<void> {
  await db.update(proposals).set({ status }).where(eq(proposals.id, proposalId));
}
