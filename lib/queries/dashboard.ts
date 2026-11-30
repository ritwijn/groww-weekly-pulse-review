import "server-only";
import { desc, eq, sql } from "drizzle-orm";
import { getRunReviews, loadArtifact } from "@/lib/analysis/run-data";
import { db, schema } from "@/lib/db";
import { readEvents } from "@/lib/events";
import { latestProposals } from "@/lib/proposals";
import type { FeeExplainer, Insights, PulseDraft, QaVerdict } from "@/lib/schemas";

const { runs, llmUsage } = schema;

export interface QuoteDetail {
  review_id: string;
  theme_id: string;
  text: string;
  source?: "play_store" | "app_store";
  rating?: number;
}

/** Everything the dashboard shows about one run, from stored artifacts (no recomputation). */
export async function getRunOverview(runId: string) {
  const d = db();
  const [run] = await d.select().from(runs).where(eq(runs.id, runId));
  if (!run) return null;
  const [insights, pulse, explainer, qa, proposals, [usage], events] = await Promise.all([
    loadArtifact<Insights>(d, runId, "insights"),
    loadArtifact<{ draft: PulseDraft; markdown: string }>(d, runId, "pulse"),
    loadArtifact<{ explainer: FeeExplainer; markdown: string }>(d, runId, "explainer"),
    loadArtifact<QaVerdict>(d, runId, "qa"),
    latestProposals(d, runId),
    d
      .select({
        tokens: sql<number>`coalesce(sum(${llmUsage.inputTokens} + ${llmUsage.outputTokens}), 0)::int`,
        cost: sql<string>`coalesce(sum(${llmUsage.costUsd}), 0)`,
        models: sql<string[]>`coalesce(array_agg(distinct ${llmUsage.model}), '{}')`,
      })
      .from(llmUsage)
      .where(eq(llmUsage.runId, runId)),
    readEvents(d, runId, 0),
  ]);
  let quotes: QuoteDetail[] = insights?.quotes ?? [];
  if (insights?.quotes.length) {
    const details = new Map((await getRunReviews(d, runId, insights.quotes.map((q) => q.review_id))).map((r) => [r.handle, r]));
    quotes = insights.quotes.map((q) => ({ ...q, source: details.get(q.review_id)?.source, rating: details.get(q.review_id)?.rating }));
  }
  const end = run.finishedAt ?? (events.at(-1)?.createdAt ?? new Date());
  return {
    run,
    insights,
    pulse,
    explainer,
    qa,
    proposals,
    quotes,
    events: events.map((e) => ({ ...e, createdAt: e.createdAt.toISOString() })),
    usage: { tokens: usage?.tokens ?? 0, costUsd: Number(usage?.cost ?? 0), models: (usage?.models ?? []).filter(Boolean) },
    durationMs: Math.max(0, new Date(end).getTime() - run.startedAt.getTime()),
    /** Time the agents worked: up to the approval request, excluding time spent waiting for a human. */
    workMs: Math.max(0, (events.find((e) => e.type === "approval.requested")?.createdAt ?? new Date(end)).getTime() - run.startedAt.getTime()),
  };
}

/** The latest run, and the latest run that produced a pulse (may be the same). */
export async function getDashboardRuns() {
  const rows = await db().select({ id: runs.id, state: runs.state }).from(runs).orderBy(desc(runs.startedAt)).limit(15);
  const latestId = rows[0]?.id ?? null;
  let withOutputs: string | null = null;
  for (const r of rows) {
    if (await loadArtifact(db(), r.id, "pulse")) {
      withOutputs = r.id;
      break;
    }
  }
  return { latestId, withOutputs };
}
