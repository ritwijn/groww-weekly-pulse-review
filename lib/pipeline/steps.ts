/**
 * The analysis pipeline as small, resumable steps. Each function is one durable workflow
 * step: it reads what earlier steps saved (artifacts / run_reviews), does one unit of work,
 * and saves its result. All counts and checks happen here in code, never in an agent.
 */
import { appConfig } from "@/config/app";
import { classifyBatch } from "@/lib/analysis/classify";
import {
  clearAssignments,
  getRunReviews,
  getSampleReviews,
  loadArtifact,
  prepareRunReviews,
  type RunReviewSet,
  saveArtifact,
  saveAssignments,
} from "@/lib/analysis/run-data";
import { computeThemeStats, needsRefinement } from "@/lib/analysis/stats";
import { runAgent } from "@/lib/agents/run-agent";
import type { AgentDefinition } from "@/lib/agents/types";
import { sources } from "@/lib/db/schema";
import { buildDocArgs, buildEmailArgs, createProposal } from "@/lib/proposals";
import { renderExplainer, renderPulse, weekOf } from "@/lib/render/markdown";
import { agentContext, contextFor, type RunServices } from "@/lib/runs/agent-context";
import {
  ExplainerDraftSchema,
  type FeeExplainer,
  type FeeIssue,
  FeeIssueDraftSchema,
  type Insights,
  PulseDraftSchema,
  type PulseDraft,
  QaVerdictSchema,
  type QaVerdict,
  QuoteSetSchema,
  type QuoteSet,
  ThemeDraftSchema,
  type ThemeDraft,
  type ThemeStats,
  type Violation,
} from "@/lib/schemas";
import {
  countWordsTool,
  familyMentions,
  fetchOfficialPageTool,
  getReviewsTool,
  keywordScanTool,
  listKnownFeesTool,
  reviewsByThemeTool,
  reviewStatsTool,
  sampleReviewsTool,
  searchReviewsTool,
  sourceLibraryTool,
  themeStatsTool,
  type ToolEnv,
  verifyQuoteTool,
} from "@/lib/tools/review-tools";
import { defineTool } from "@/lib/tools/define-tool";
import type { FetchedPage } from "@/lib/tools/fetch-page";
import { checkQuotes, runAllChecks } from "@/lib/validate/checks";
import { prompts } from "@/prompts";
import { z } from "zod";

/** The run can't continue without a human (e.g. no fee had enough evidence). */
export class NeedsAttentionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NeedsAttentionError";
  }
}

const env = (s: RunServices, extra: Partial<ToolEnv> = {}): ToolEnv => ({ db: s.db, runId: s.runId, ...extra });

const themeStatsFrom = (s: RunServices) => () => loadArtifact<{ themes: ThemeStats[] }>(s.db, s.runId, "theme_stats").then((a) => a?.themes ?? null);

// ---------- 1. Prepare ----------

export async function stepPrepareReviews(s: RunServices, now: Date): Promise<RunReviewSet> {
  const set = await prepareRunReviews(s.db, s.runId, now);
  await saveArtifact(s.db, s.runId, "review_set", set);
  if (set.reviewCount === 0) throw new NeedsAttentionError("No reviews in the analysis window.");
  return set;
}

// ---------- 2. Themes ----------

export async function stepThemeDefine(s: RunServices, mode: "define" | "refine" = "define"): Promise<ThemeDraft> {
  const e = env(s, { themeStats: themeStatsFrom(s) });
  const prompt = mode === "define" ? prompts.themeAnalystDefine : prompts.themeAnalystRefine;
  const agent: AgentDefinition<typeof ThemeDraftSchema> = {
    id: "theme-analyst",
    name: "Theme Analyst",
    system: prompt,
    tools:
      mode === "define"
        ? [reviewStatsTool(e), sampleReviewsTool(e), searchReviewsTool(e), getReviewsTool(e)]
        : [themeStatsTool(e), reviewsByThemeTool(e), sampleReviewsTool(e), searchReviewsTool(e)],
    output: ThemeDraftSchema,
    outputName: "theme_draft",
    outputDescription: "Submit the theme definitions.",
  };
  const previous = mode === "refine" ? await loadArtifact<ThemeDraft>(s.db, s.runId, "theme_draft") : null;
  const { output } = await runAgent(agent, { mode, max_themes: appConfig.analysis.maxThemes, previous_themes: previous }, agentContext(s, "theme-analyst"));
  await saveArtifact(s.db, s.runId, "theme_draft", output);
  if (mode === "refine") await clearAssignments(s.db, s.runId);
  await s.emit("theme-analyst", "agent.handoff", { to: "classifier", themes: output.themes.map((t) => t.label) });
  return output;
}

export async function classifyBatchCount(s: RunServices): Promise<number> {
  const set = await loadArtifact<RunReviewSet>(s.db, s.runId, "review_set");
  return Math.ceil((set?.sampleSize ?? 0) / appConfig.analysis.classifyBatchSize);
}

export async function stepClassifyBatch(s: RunServices, index: number): Promise<number> {
  const draft = await loadArtifact<ThemeDraft>(s.db, s.runId, "theme_draft");
  if (!draft) throw new Error("No theme draft to classify against");
  const size = appConfig.analysis.classifyBatchSize;
  const batch = (await getSampleReviews(s.db, s.runId)).slice(index * size, (index + 1) * size);
  if (batch.length === 0) return 0;
  const assignments = await classifyBatch(batch, draft.themes, contextFor(s, appConfig.classification));
  await saveAssignments(s.db, s.runId, assignments);
  await s.emit("classifier", "tool.result", { tool: "classify_batch", batch: index + 1, reviews: batch.length });
  return batch.length;
}

export async function stepThemeStats(s: RunServices, now: Date): Promise<{ themes: ThemeStats[]; topThemes: string[]; refine: boolean }> {
  const draft = await loadArtifact<ThemeDraft>(s.db, s.runId, "theme_draft");
  if (!draft) throw new Error("No theme draft");
  const sample = await getSampleReviews(s.db, s.runId);
  const assigned = sample.filter((r) => r.themeId).map((r) => ({ themeId: r.themeId!, rating: r.rating, reviewedAt: r.reviewedAt }));
  const stats = computeThemeStats(draft, assigned, now, appConfig.analysis.topThemes);
  await saveArtifact(s.db, s.runId, "theme_stats", stats);
  return { ...stats, refine: needsRefinement(stats.themes, appConfig.analysis.otherBucketMaxShare) };
}

// ---------- 3. Fee issue ----------

export async function stepFeeInvestigate(s: RunServices): Promise<FeeIssue> {
  const e = env(s);
  const agent: AgentDefinition<typeof FeeIssueDraftSchema> = {
    id: "fee-investigator",
    name: "Fee Investigator",
    system: prompts.feeInvestigator,
    tools: [keywordScanTool(e), searchReviewsTool(e), getReviewsTool(e), listKnownFeesTool(e)],
    output: FeeIssueDraftSchema,
    outputName: "fee_issue",
    outputDescription: "Submit the single most misunderstood fee with evidence.",
    // Evidence rules are enforced at submit time, so the agent can pick again instead of the run stopping.
    validateOutput: async (draft) => {
      const families = Object.keys(appConfig.feeKeywordFamilies);
      if (!families.includes(draft.family)) return `Unknown family "${draft.family}". Use one of: ${families.join(", ")}.`;
      const min = appConfig.analysis.minFeeMentions;
      const mentions = await familyMentions(s.db, s.runId, draft.family);
      if (mentions.count < min) {
        const counts = await Promise.all(families.map(async (f) => [f, (await familyMentions(s.db, s.runId, f)).count] as const));
        const ok = counts.filter(([, n]) => n >= min).map(([f, n]) => `${f} (${n})`);
        return `"${draft.family}" has only ${mentions.count} mentions; at least ${min} are required. Families that qualify: ${ok.join(", ") || "none"}.`;
      }
      const outside = draft.evidence_review_ids.filter((id) => !mentions.handles.has(id));
      if (outside.length) {
        return `These evidence reviews don't mention ${draft.family}: ${outside.join(", ")}. Cite reviews returned by keyword_scan or search_reviews for this family.`;
      }
      return null;
    },
  };
  const { output } = await runAgent(agent, { families: Object.keys(appConfig.feeKeywordFamilies) }, agentContext(s, "fee-investigator"));

  // Counts and evidence are checked in code [RI-4, RI-5].
  const mentions = await familyMentions(s.db, s.runId, output.family);
  const issue: FeeIssue = {
    ...output,
    evidence_review_ids: output.evidence_review_ids.filter((id) => mentions.handles.has(id)),
    mention_count: mentions.count,
  };
  await saveArtifact(s.db, s.runId, "fee_issue", issue);
  if (!(output.family in appConfig.feeKeywordFamilies)) throw new NeedsAttentionError(`Unknown fee family "${output.family}".`);
  if (issue.mention_count < appConfig.analysis.minFeeMentions) {
    throw new NeedsAttentionError(
      `No fee issue had enough evidence this week (${issue.fee_name}: ${issue.mention_count} mentions, need ${appConfig.analysis.minFeeMentions}).`,
    );
  }
  if (issue.evidence_review_ids.length < 2) {
    throw new NeedsAttentionError(`The evidence reviews for ${issue.fee_name} don't mention that fee.`);
  }
  await s.emit("fee-investigator", "agent.handoff", { to: "explainer-writer", fee: issue.fee_name, mentions: issue.mention_count });
  return issue;
}

// ---------- 4. Quotes ----------

export async function stepQuotes(s: RunServices): Promise<QuoteSet> {
  const stats = await loadArtifact<{ themes: ThemeStats[]; topThemes: string[] }>(s.db, s.runId, "theme_stats");
  if (!stats) throw new Error("No theme stats");
  const e = env(s);
  const agent: AgentDefinition<typeof QuoteSetSchema> = {
    id: "quote-curator",
    name: "Quote Curator",
    system: prompts.quoteCurator,
    tools: [reviewsByThemeTool(e), verifyQuoteTool(e), getReviewsTool(e)],
    output: QuoteSetSchema,
    outputName: "quote_set",
    outputDescription: "Submit exactly 3 verified quotes, one per top theme.",
  };
  const top = stats.topThemes.map((id) => stats.themes.find((t) => t.id === id)).filter(Boolean);
  const { output } = await runAgent(agent, { top_themes: top.map((t) => ({ id: t!.id, label: t!.label })) }, agentContext(s, "quote-curator"));

  const texts = new Map((await getRunReviews(s.db, s.runId, output.quotes.map((q) => q.review_id))).map((r) => [r.handle, r.text]));
  const violations = checkQuotes(output.quotes, (id) => texts.get(id), stats.topThemes);
  if (violations.length) throw new NeedsAttentionError(`Quotes failed verification: ${violations.map((v) => v.message).join("; ")}`);
  await saveArtifact(s.db, s.runId, "quotes", output);
  return output;
}

// ---------- 5. Insights ----------

export async function stepAssembleInsights(s: RunServices, now: Date): Promise<Insights> {
  const [set, stats, fee, quotes] = await Promise.all([
    loadArtifact<RunReviewSet>(s.db, s.runId, "review_set"),
    loadArtifact<{ themes: ThemeStats[]; topThemes: string[] }>(s.db, s.runId, "theme_stats"),
    loadArtifact<FeeIssue>(s.db, s.runId, "fee_issue"),
    loadArtifact<QuoteSet>(s.db, s.runId, "quotes"),
  ]);
  if (!set || !stats || !fee || !quotes) throw new Error("Insights inputs are missing");
  const insights: Insights = {
    run_date: weekOf(now),
    window: { start: weekOf(new Date(set.windowStart)), end: weekOf(new Date(set.windowEnd)), weeks: appConfig.analysis.windowWeeks },
    review_count: set.reviewCount,
    analyzed_count: set.analyzedCount,
    excluded_count: set.excludedCount,
    excluded_short_count: set.excludedShortCount,
    excluded_generic_count: set.excludedGenericCount,
    excluded_avg_rating: set.excludedAvgRating,
    min_words: set.minWords,
    sample_size: set.sampleSize,
    sampled: set.sampled,
    themes: stats.themes,
    top_themes: stats.topThemes,
    quotes: quotes.quotes,
    fee_issue: fee,
  };
  await saveArtifact(s.db, s.runId, "insights", insights);
  return insights;
}

// ---------- 6. Writers ----------

export async function stepWritePulse(s: RunServices, fixes: string[] = []): Promise<{ draft: PulseDraft; markdown: string }> {
  const insights = await loadArtifact<Insights>(s.db, s.runId, "insights");
  if (!insights) throw new Error("No insights");
  const agent: AgentDefinition<typeof PulseDraftSchema> = {
    id: "pulse-writer",
    name: "Pulse Writer",
    system: prompts.pulseWriter,
    tools: [countWordsTool()],
    output: PulseDraftSchema,
    outputName: "pulse_draft",
    outputDescription: "Submit the theme summaries, key observation and 3 action ideas.",
  };
  const previous = fixes.length ? await loadArtifact<{ draft: PulseDraft }>(s.db, s.runId, "pulse") : null;
  const { output } = await runAgent(agent, { insights, previous_draft: previous?.draft, qa_fixes: fixes }, agentContext(s, "pulse-writer"));
  const result = { draft: output, markdown: renderPulse(insights, output) };
  await saveArtifact(s.db, s.runId, "pulse", result);
  return result;
}

export async function stepWriteExplainer(s: RunServices, fixes: string[] = []): Promise<{ explainer: FeeExplainer; markdown: string }> {
  const insights = await loadArtifact<Insights>(s.db, s.runId, "insights");
  if (!insights) throw new Error("No insights");
  const fetched = new Map<string, FetchedPage>();
  const e = env(s, { fetched });
  const agent: AgentDefinition<typeof ExplainerDraftSchema> = {
    id: "explainer-writer",
    name: "Explainer Writer",
    system: prompts.explainerWriter,
    tools: [sourceLibraryTool(e), fetchOfficialPageTool(e)],
    output: ExplainerDraftSchema,
    outputName: "explainer_draft",
    outputDescription: "Submit 1–6 bullets and exactly 2 source ids or fetched URLs.",
  };
  const previous = fixes.length ? await loadArtifact<{ explainer: FeeExplainer }>(s.db, s.runId, "explainer") : null;
  const { output } = await runAgent(
    agent,
    { fee_issue: insights.fee_issue, previous_explainer: previous?.explainer, qa_fixes: fixes },
    agentContext(s, "explainer-writer"),
  );

  // Code maps citations to URLs; the model never writes a URL that isn't a library entry or a fetched page [FE-4].
  const library = await s.db.select().from(sources);
  const today = weekOf(new Date());
  const cited = output.sources.map((ref) => {
    const entry = library.find((l) => l.id === ref || l.url === ref);
    if (entry) return { url: entry.url, checked: entry.verifiedAt };
    const page = fetched.get(ref);
    if (page) return { url: page.url, checked: today };
    return null;
  });
  if (cited.some((c) => c === null)) {
    throw new NeedsAttentionError(`The explainer cited a source that isn't in the library or fetched this run: ${output.sources.join(", ")}`);
  }
  const explainer: FeeExplainer = {
    fee_name: insights.fee_issue.fee_name,
    addresses: insights.fee_issue.confusion_summary,
    bullets: output.bullets,
    source_urls: cited.map((c) => c!.url),
    last_checked: cited.map((c) => c!.checked).sort()[0],
  };
  const result = { explainer, markdown: renderExplainer(explainer), fetched: [...fetched.values()].map((p) => ({ url: p.url, fetchedAt: p.fetchedAt })) };
  await saveArtifact(s.db, s.runId, "explainer", result);
  return result;
}

// ---------- 7. QA ----------

export async function codeViolations(s: RunServices): Promise<Violation[]> {
  const [insights, pulse, expl] = await Promise.all([
    loadArtifact<Insights>(s.db, s.runId, "insights"),
    loadArtifact<{ draft: PulseDraft; markdown: string }>(s.db, s.runId, "pulse"),
    loadArtifact<{ explainer: FeeExplainer; markdown: string }>(s.db, s.runId, "explainer"),
  ]);
  if (!insights || !pulse || !expl) throw new Error("Drafts are missing");
  const texts = new Map((await getRunReviews(s.db, s.runId, insights.quotes.map((q) => q.review_id))).map((r) => [r.handle, r.text]));
  return runAllChecks({
    insights,
    pulseMarkdown: pulse.markdown,
    pulseDraft: pulse.draft,
    explainer: expl.explainer,
    explainerMarkdown: expl.markdown,
    reviewText: (id) => texts.get(id),
  });
}

export async function stepQa(s: RunServices, round: number): Promise<QaVerdict & { violations: Violation[] }> {
  const e = env(s);
  const runChecks = defineTool({
    name: "run_checks",
    kind: "read",
    description: "Runs the automatic checks (lengths, verbatim quotes, sources, tone, invented numbers, PII) on both drafts.",
    input: z.object({}),
    execute: async () => {
      const v = await codeViolations(s);
      return v.length ? { violations: v } : { violations: [], note: "All automatic checks pass." };
    },
  });
  const [pulse, expl, insights] = await Promise.all([
    loadArtifact<{ markdown: string }>(s.db, s.runId, "pulse"),
    loadArtifact<{ markdown: string }>(s.db, s.runId, "explainer"),
    loadArtifact<Insights>(s.db, s.runId, "insights"),
  ]);
  const agent: AgentDefinition<typeof QaVerdictSchema> = {
    id: "qa-critic",
    name: "QA Critic",
    system: prompts.qaCritic,
    tools: [runChecks, getReviewsTool(e)],
    output: QaVerdictSchema,
    outputName: "qa_verdict",
    outputDescription: "Submit pass, or revise with precise fixes.",
  };
  const { output } = await runAgent(
    agent,
    { round, pulse_markdown: pulse?.markdown, explainer_markdown: expl?.markdown, fee_issue: insights?.fee_issue },
    agentContext(s, "qa-critic"),
  );

  // The code checks are authoritative: any violation forces a revision, whatever the critic said.
  const violations = await codeViolations(s);
  const fixes = [
    ...output.fixes,
    ...violations
      .filter((v) => v.target === "pulse" || v.target === "explainer")
      .map((v) => ({ target: v.target as "pulse" | "explainer", instruction: v.message })),
  ];
  const verdict = { ...output, status: fixes.length ? ("revise" as const) : ("pass" as const), fixes, violations };
  await saveArtifact(s.db, s.runId, "qa", verdict);
  if (verdict.status === "revise") {
    await s.emit("qa-critic", "qa.revision_requested", { round, fixes: fixes.map((f) => `${f.target}: ${f.instruction}`) });
  }
  return verdict;
}

/** Quote/theme violations can't be fixed by rewriting text; they need a human. */
export function blockingViolations(violations: Violation[]): Violation[] {
  return violations.filter((v) => v.target === "themes" || v.target === "quotes" || v.target === "fee");
}

// ---------- 8. Publisher ----------

export async function stepPublish(s: RunServices): Promise<{ doc: string; email: string }> {
  const [insights, pulse, expl] = await Promise.all([
    loadArtifact<Insights>(s.db, s.runId, "insights"),
    loadArtifact<{ draft: PulseDraft; markdown: string }>(s.db, s.runId, "pulse"),
    loadArtifact<{ explainer: FeeExplainer; markdown: string }>(s.db, s.runId, "explainer"),
  ]);
  if (!insights || !pulse || !expl) throw new Error("Drafts are missing");
  const validation = await codeViolations(s);
  const queued: { doc?: string; email?: string } = {};

  const proposeDoc = defineTool({
    name: "propose_append_to_doc",
    kind: "propose",
    description: "Queues the Pulse Log entry for admin approval. Does not write anything to the Pulse Log.",
    input: z.object({}),
    execute: async () => {
      const p = await createProposal(s.db, s.runId, "doc", buildDocArgs(insights, pulse.markdown, expl.explainer, s.runId), validation);
      queued.doc = p.id;
      return { proposal_id: p.id, status: "queued_for_human_approval" };
    },
  });
  const proposeEmail = defineTool({
    name: "propose_email_draft",
    kind: "propose",
    description: "Queues the email draft for admin approval. Does not create or send any email.",
    input: z.object({ intro: z.string().min(10).max(400) }),
    execute: async ({ intro }) => {
      const p = await createProposal(s.db, s.runId, "email", buildEmailArgs(insights, pulse.markdown, expl.markdown, intro, s.runId), validation);
      queued.email = p.id;
      return { proposal_id: p.id, status: "queued_for_human_approval" };
    },
  });
  const agent: AgentDefinition<z.ZodObject<{ summary: z.ZodString }>> = {
    id: "publisher",
    name: "Publisher",
    system: prompts.publisher,
    tools: [proposeDoc, proposeEmail],
    output: z.object({ summary: z.string().min(5).max(300) }),
    outputName: "publish_summary",
    outputDescription: "Submit a one-sentence summary after queuing both proposals.",
  };
  await runAgent(agent, { pulse_markdown: pulse.markdown, explainer_markdown: expl.markdown, fee: insights.fee_issue.fee_name }, agentContext(s, "publisher"));

  // Safety net: both proposals must exist even if the agent skipped one; code builds them the same way.
  if (!queued.doc) queued.doc = (await createProposal(s.db, s.runId, "doc", buildDocArgs(insights, pulse.markdown, expl.explainer, s.runId), validation)).id;
  if (!queued.email) {
    const intro = "Here is this week's product pulse, with a reusable support explanation for the fee users are asking about most.";
    queued.email = (await createProposal(s.db, s.runId, "email", buildEmailArgs(insights, pulse.markdown, expl.markdown, intro, s.runId), validation)).id;
  }
  await s.emit("publisher", "approval.requested", { doc_proposal: queued.doc, email_proposal: queued.email });
  return { doc: queued.doc, email: queued.email };
}
