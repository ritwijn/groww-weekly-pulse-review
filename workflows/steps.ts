/**
 * Durable workflow steps. Each wraps one pipeline function and rebuilds its services from the
 * environment (steps run in their own invocations, so nothing is shared in memory).
 * Rate-limit waits become RetryableError so the workflow waits without holding a function open.
 */
import { FatalError, RetryableError } from "workflow";
import { ResumeLaterError } from "@/lib/agents/types";
import { collectReviews } from "@/lib/collect/collect";
import { createDb } from "@/lib/db/client";
import { appBaseUrl, providerKeys, serverEnv } from "@/lib/env-core";
import { executeApprovedProposal } from "@/lib/pipeline/execute";
import * as P from "@/lib/pipeline/steps";
import { runServices } from "@/lib/runs/agent-context";
import { setRunState, type RunState } from "@/lib/runs/lifecycle";
import { saveArtifact } from "@/lib/analysis/run-data";
import { llmUsage } from "@/lib/db/schema";
import { eq, sql } from "drizzle-orm";

export const NEEDS_ATTENTION = "NEEDS_ATTENTION:";

async function services(runId: string) {
  const db = createDb(serverEnv().DATABASE_URL);
  const [used] = await db
    .select({ n: sql<number>`coalesce(sum(${llmUsage.inputTokens} + ${llmUsage.outputTokens}), 0)::int` })
    .from(llmUsage)
    .where(eq(llmUsage.runId, runId));
  // Hand control back well before the Hobby 300 s function limit; agents checkpoint and resume.
  return { ...runServices(db, runId, providerKeys(), used?.n ?? 0), deadline: Date.now() + 200_000 };
}

/** Maps pipeline errors to workflow semantics. */
async function guarded<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof ResumeLaterError) throw new RetryableError(error.message, { retryAfter: error.waitMs + 1000 });
    if (error instanceof P.NeedsAttentionError) throw new FatalError(`${NEEDS_ATTENTION} ${error.message}`);
    throw error;
  }
}

export async function setState(runId: string, state: RunState, error?: string) {
  "use step";
  const s = await services(runId);
  await setRunState(s.db, s.emit, runId, state, error ? { error } : {});
}

export async function collect(runId: string): Promise<string> {
  "use step";
  const s = await services(runId);
  await setRunState(s.db, s.emit, runId, "COLLECTING");
  await s.emit("collector", "agent.started", { name: "Collector", kind: "tool step" });
  const report = await collectReviews(s.db);
  await saveArtifact(s.db, runId, "collection", report);
  for (const [source, r] of Object.entries(report.perSource)) {
    for (const w of r.warnings) await s.emit("collector", "warning", { source, message: w });
  }
  await s.emit("collector", "agent.finished", {
    inserted: report.totalInserted,
    play_store: report.perSource.play_store.inserted,
    app_store: report.perSource.app_store.inserted,
  });
  return report.startedAt;
}

export async function prepare(runId: string, nowIso: string) {
  "use step";
  const s = await services(runId);
  await setRunState(s.db, s.emit, runId, "ANALYZING");
  const set = await guarded(() => P.stepPrepareReviews(s, new Date(nowIso)));
  await setRunState(s.db, s.emit, runId, "ANALYZING", {
    reviewCount: set.reviewCount,
    windowStart: new Date(set.windowStart).toISOString().slice(0, 10),
    windowEnd: new Date(set.windowEnd).toISOString().slice(0, 10),
  });
  return { reviewCount: set.reviewCount, sampleSize: set.sampleSize };
}

export async function themeDefine(runId: string, mode: "define" | "refine") {
  "use step";
  const s = await services(runId);
  await guarded(() => P.stepThemeDefine(s, mode));
}
themeDefine.maxRetries = 30;

export async function batchCount(runId: string): Promise<number> {
  "use step";
  return P.classifyBatchCount(await services(runId));
}

export async function classify(runId: string, index: number) {
  "use step";
  const s = await services(runId);
  await guarded(() => P.stepClassifyBatch(s, index));
}
classify.maxRetries = 30;

export async function themeStats(runId: string, nowIso: string): Promise<{ refine: boolean }> {
  "use step";
  const s = await services(runId);
  const stats = await P.stepThemeStats(s, new Date(nowIso));
  return { refine: stats.refine };
}

export async function quotes(runId: string) {
  "use step";
  const s = await services(runId);
  await guarded(() => P.stepQuotes(s));
}
quotes.maxRetries = 30;

export async function feeIssue(runId: string) {
  "use step";
  const s = await services(runId);
  await guarded(() => P.stepFeeInvestigate(s));
}
feeIssue.maxRetries = 30;

export async function insights(runId: string, nowIso: string) {
  "use step";
  const s = await services(runId);
  await guarded(() => P.stepAssembleInsights(s, new Date(nowIso)));
  await setRunState(s.db, s.emit, runId, "WRITING");
}

export async function writePulse(runId: string, fixes: string[]) {
  "use step";
  const s = await services(runId);
  await guarded(() => P.stepWritePulse(s, fixes));
}
writePulse.maxRetries = 30;

export async function writeExplainer(runId: string, fixes: string[]) {
  "use step";
  const s = await services(runId);
  await guarded(() => P.stepWriteExplainer(s, fixes));
}
writeExplainer.maxRetries = 30;

export async function qa(
  runId: string,
  round: number,
): Promise<{ status: "pass" | "revise"; pulse: string[]; explainer: string[]; blocking: string[]; codeViolations: string[] }> {
  "use step";
  const s = await services(runId);
  if (round === 1) await setRunState(s.db, s.emit, runId, "REVIEWING");
  const verdict = await guarded(() => P.stepQa(s, round));
  return {
    status: verdict.status,
    pulse: verdict.fixes.filter((f) => f.target === "pulse").map((f) => f.instruction),
    explainer: verdict.fixes.filter((f) => f.target === "explainer").map((f) => f.instruction),
    blocking: P.blockingViolations(verdict.violations).map((v) => v.message),
    codeViolations: verdict.violations.map((v) => v.message),
  };
}
qa.maxRetries = 30;

/** Records the critic's remaining notes when the drafts go ahead to approval without them. */
export async function noteQaAdvisory(runId: string, notes: string[]): Promise<void> {
  "use step";
  const s = await services(runId);
  await s.emit("qa-critic", "warning", {
    message: `All automatic checks pass. The QA Critic's remaining suggestions were not applied after ${notes.length ? "the last revision" : "review"}; the admin decides on the approval page.`,
    notes,
  });
}

export async function publish(runId: string): Promise<{ doc: string; email: string }> {
  "use step";
  const s = await services(runId);
  await setRunState(s.db, s.emit, runId, "PUBLISHING");
  const ids = await guarded(() => P.stepPublish(s));
  await setRunState(s.db, s.emit, runId, "AWAITING_APPROVAL");
  return ids;
}
publish.maxRetries = 30;

export async function execute(runId: string, proposalId: string, sha256: string) {
  "use step";
  const s = await services(runId);
  return executeApprovedProposal({
    db: s.db,
    emit: s.emit,
    runId,
    proposalId,
    approvedSha256: sha256,
    baseUrl: appBaseUrl(),
    token: serverEnv().MCP_INTERNAL_TOKEN,
  });
}
