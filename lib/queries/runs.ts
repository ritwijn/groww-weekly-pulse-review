import "server-only";
import { asc, desc, eq, sql } from "drizzle-orm";
import { loadArtifact } from "@/lib/analysis/run-data";
import { db, schema } from "@/lib/db";
import type { FeeExplainer, Insights, PulseDraft, QaVerdict, Violation } from "@/lib/schemas";
import type { CollectionReport } from "@/lib/collect/types";
import { latestProposals } from "@/lib/proposals";

const { runs, llmUsage, mcpCalls, approvals, proposals, artifacts, docEntries, emailDrafts } = schema;

/** Runs, newest first. `visitor` hides failed runs and local test runs. */
export async function listRuns(limit = 50, { visitor = false }: { visitor?: boolean } = {}) {
  const all = await db().select().from(runs).orderBy(desc(runs.startedAt)).limit(visitor ? limit * 3 : limit);
  const rows = visitor ? all.filter((r) => r.trigger !== "local" && r.state !== "FAILED" && r.state !== "NEEDS_ATTENTION").slice(0, limit) : all;
  const fee = await db()
    .select({ runId: artifacts.runId, json: artifacts.json })
    .from(artifacts)
    .where(eq(artifacts.kind, "fee_issue"))
    .orderBy(desc(artifacts.version));
  const feeByRun = new Map<string, string>();
  for (const f of fee) if (!feeByRun.has(f.runId)) feeByRun.set(f.runId, (f.json as { fee_name?: string }).fee_name ?? "");
  const props = await db().select({ runId: proposals.runId, action: proposals.action, status: proposals.status, version: proposals.version }).from(proposals).orderBy(desc(proposals.version));
  const propByRun = new Map<string, { doc?: string; email?: string }>();
  for (const p of props) {
    const entry = propByRun.get(p.runId) ?? {};
    if (!entry[p.action]) entry[p.action] = p.status;
    propByRun.set(p.runId, entry);
  }
  return rows.map((r) => ({ ...r, feeName: feeByRun.get(r.id) ?? null, proposals: propByRun.get(r.id) ?? {} }));
}

export async function latestRun() {
  const [row] = await db().select().from(runs).orderBy(desc(runs.startedAt)).limit(1);
  return row ?? null;
}

export async function latestCompletedRunWithOutputs() {
  const rows = await db().select().from(runs).orderBy(desc(runs.startedAt)).limit(20);
  for (const r of rows) {
    const pulse = await loadArtifact<{ markdown: string }>(db(), r.id, "pulse");
    const expl = await loadArtifact<{ explainer: FeeExplainer; markdown: string }>(db(), r.id, "explainer");
    if (pulse && expl && ["AWAITING_APPROVAL", "COMPLETED"].includes(r.state)) return { run: r, pulse, explainer: expl };
  }
  return null;
}

/** The doc entry and email draft a run produced, with their Google links (null when Google wasn't connected). */
export async function runOutputs(runId: string) {
  const [[doc], [draft]] = await Promise.all([
    db()
      .select({ weekOf: docEntries.weekOf, externalUrl: docEntries.externalUrl })
      .from(docEntries)
      .where(eq(docEntries.runId, runId))
      .orderBy(desc(docEntries.createdAt))
      .limit(1),
    db()
      .select({ id: emailDrafts.id, subject: emailDrafts.subject, externalUrl: emailDrafts.externalUrl })
      .from(emailDrafts)
      .where(eq(emailDrafts.runId, runId))
      .orderBy(desc(emailDrafts.createdAt))
      .limit(1),
  ]);
  return { doc: doc ? { weekOf: String(doc.weekOf), externalUrl: doc.externalUrl } : null, draft: draft ?? null };
}

export async function runGoogleLinks(runId: string) {
  const { doc, draft } = await runOutputs(runId);
  return { docUrl: doc?.externalUrl ?? null, draftUrl: draft?.externalUrl ?? null };
}

export async function getRunDetail(runId: string) {
  const [run] = await db().select().from(runs).where(eq(runs.id, runId));
  if (!run) return null;
  const d = db();
  const [insights, pulse, explainer, qa, collection, usage, calls, props, approvalRows, reviewSet] = await Promise.all([
    loadArtifact<Insights>(d, runId, "insights"),
    loadArtifact<{ draft: PulseDraft; markdown: string }>(d, runId, "pulse"),
    loadArtifact<{ explainer: FeeExplainer; markdown: string; fetched?: { url: string; fetchedAt: string }[] }>(d, runId, "explainer"),
    loadArtifact<QaVerdict & { violations: Violation[] }>(d, runId, "qa"),
    loadArtifact<CollectionReport>(d, runId, "collection"),
    d
      .select({
        agentId: llmUsage.agentId,
        model: llmUsage.model,
        calls: sql<number>`count(*)::int`,
        inputTokens: sql<number>`sum(${llmUsage.inputTokens})::int`,
        outputTokens: sql<number>`sum(${llmUsage.outputTokens})::int`,
        costUsd: sql<string>`sum(${llmUsage.costUsd})`,
      })
      .from(llmUsage)
      .where(eq(llmUsage.runId, runId))
      .groupBy(llmUsage.agentId, llmUsage.model),
    d.select().from(mcpCalls).where(eq(mcpCalls.runId, runId)).orderBy(asc(mcpCalls.createdAt)),
    latestProposals(d, runId),
    d
      .select({ decision: approvals.decision, decidedAt: approvals.decidedAt, sha: approvals.payloadSha256, action: proposals.action, version: proposals.version })
      .from(approvals)
      .innerJoin(proposals, eq(approvals.proposalId, proposals.id))
      .where(eq(proposals.runId, runId))
      .orderBy(asc(approvals.decidedAt)),
    loadArtifact<{ reviewCount: number; sampleSize: number; sampled: boolean; analyzedCount?: number; excludedCount?: number }>(d, runId, "review_set"),
  ]);
  return { run, insights, pulse, explainer, qa, collection, usage, calls, proposals: props, approvals: approvalRows, reviewSet };
}

export async function listDocEntries() {
  return db().select().from(docEntries).orderBy(desc(docEntries.createdAt));
}

export async function listDrafts() {
  return db().select().from(emailDrafts).orderBy(desc(emailDrafts.createdAt));
}

export async function getDraft(id: string) {
  const [row] = await db().select().from(emailDrafts).where(eq(emailDrafts.id, id));
  return row ?? null;
}

/** Pending MCP actions across runs that are waiting for approval (latest version per action). */
export async function pendingApprovalCount(): Promise<number> {
  const waiting = await db().select({ id: runs.id }).from(runs).where(eq(runs.state, "AWAITING_APPROVAL"));
  let n = 0;
  for (const r of waiting) {
    const latest = await latestProposals(db(), r.id);
    n += [latest.doc, latest.email].filter((p) => p?.status === "pending").length;
  }
  return n;
}

/** The most recent run that has proposals waiting for a decision, if any. */
export async function latestRunAwaitingApproval() {
  const [row] = await db().select().from(runs).where(eq(runs.state, "AWAITING_APPROVAL")).orderBy(desc(runs.startedAt)).limit(1);
  return row ?? null;
}
