/**
 * Contracts between agents, the orchestrator and the UI (architecture §5, PRD §9).
 * "Draft"/"Output" schemas are what agents submit; everything with counts is assembled in code.
 */
import { z } from "zod";

export const ReviewHandle = z.string().regex(/^R\d+$/, 'Review ids look like "R123"');
export const ThemeId = z.string().regex(/^T[1-5]$/, 'Theme ids are "T1".."T5"');
export const OTHER_THEME = "T0";

// ---------- Theme Analyst ----------
export const ThemeDraftSchema = z.object({
  themes: z
    .array(
      z.object({
        id: ThemeId,
        label: z.string().min(3).max(60).describe("Short, specific label, e.g. 'DP charges on selling'"),
        description: z.string().min(10).max(200).describe("One sentence on what users say"),
        inclusion_rule: z.string().min(10).max(250).describe("How to decide whether a review belongs here"),
        kind: z
          .enum(["problem", "request", "praise"])
          .describe("problem = something going wrong or confusing; request = a missing feature; praise = positive feedback"),
      }),
    )
    .min(2)
    .max(5),
});
export type ThemeDraft = z.infer<typeof ThemeDraftSchema>;

export interface ThemeStats {
  id: string;
  label: string;
  description: string;
  kind: "problem" | "request" | "praise" | "other";
  count: number;
  sharePct: number;
  avgRating: number;
  negSharePct: number;
  recentSharePct: number;
  score: number;
  rank: number;
}

// ---------- Classification (tool step, not an agent) ----------
export const ClassificationSchema = z.object({
  assignments: z.array(z.object({ review_id: ReviewHandle, theme_id: z.string() })),
});

// ---------- Fee Investigator ----------
export const FeeIssueDraftSchema = z.object({
  fee_name: z.string().min(3).max(60).describe("The specific fee, e.g. 'DP charges'"),
  family: z.string().describe("The keyword family from keyword_scan this fee belongs to"),
  confusion_summary: z
    .string()
    .min(20)
    .max(300)
    .describe("What users believe vs. what actually happens, in one or two neutral sentences"),
  evidence_review_ids: z.array(ReviewHandle).min(2).max(3),
});
export type FeeIssueDraft = z.infer<typeof FeeIssueDraftSchema>;

export interface FeeIssue extends FeeIssueDraft {
  mention_count: number;
}

// ---------- Quote Curator ----------
export const QuoteSetSchema = z.object({
  quotes: z
    .array(
      z.object({
        review_id: ReviewHandle,
        theme_id: ThemeId,
        text: z.string().min(5).max(400).describe("A contiguous, word-for-word span of the review, ≤ 40 words"),
      }),
    )
    .length(3),
});
export type QuoteSet = z.infer<typeof QuoteSetSchema>;
export type Quote = QuoteSet["quotes"][number];

// ---------- Insights (assembled in code) [PRD §9.1] ----------
export interface Insights {
  run_date: string;
  window: { start: string; end: string; weeks: number };
  review_count: number;
  /** Reviews with at least `min_words` words (the ones themes and quotes come from). Older runs lack these. */
  analyzed_count?: number;
  excluded_count?: number;
  excluded_short_count?: number;
  excluded_generic_count?: number;
  excluded_avg_rating?: number | null;
  min_words?: number;
  /** Reviews classified: all analyzable ones, or a stratified sample of them. */
  sample_size: number;
  sampled: boolean;
  themes: ThemeStats[];
  top_themes: string[];
  quotes: Quote[];
  fee_issue: FeeIssue;
}

// ---------- Pulse Writer ----------
export const PulseDraftSchema = z.object({
  theme_summaries: z
    .array(z.object({ theme_id: ThemeId, summary: z.string().min(10).max(220).describe("≤ 25 words") }))
    .length(3),
  key_observation: z.string().min(20).max(500).describe("What's going wrong or trending, ≤ 60 words"),
  action_ideas: z.array(z.string().min(10).max(250).describe("Specific, owner-friendly, ≤ 30 words")).length(3),
});
export type PulseDraft = z.infer<typeof PulseDraftSchema>;

// ---------- Explainer Writer ----------
export const ExplainerDraftSchema = z.object({
  bullets: z.array(z.string().min(10).max(300)).min(1).max(6),
  sources: z
    .array(z.string().describe("A source id from get_source_library, or an official URL you fetched"))
    .length(2),
});
export type ExplainerDraft = z.infer<typeof ExplainerDraftSchema>;

export interface FeeExplainer {
  fee_name: string;
  addresses: string;
  bullets: string[];
  source_urls: string[];
  last_checked: string;
}

// ---------- QA Critic ----------
export const QaVerdictSchema = z.object({
  status: z.enum(["pass", "revise"]),
  fixes: z
    .array(z.object({ target: z.enum(["pulse", "explainer"]), instruction: z.string().min(5).max(300) }))
    .max(6),
  notes: z.string().max(500).describe("One or two sentences for the run log"),
});
export type QaVerdict = z.infer<typeof QaVerdictSchema>;

export interface Violation {
  check: string;
  target: "themes" | "quotes" | "fee" | "pulse" | "explainer";
  message: string;
}
