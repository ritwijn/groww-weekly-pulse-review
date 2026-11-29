import { and, count, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { appConfig } from "@/config/app";
import { handleOf, getRunReviews, queryRunReviews, snippet, type RunReview } from "@/lib/analysis/run-data";
import type { Db } from "@/lib/db/client";
import { reviews, runReviews, sources } from "@/lib/db/schema";
import { countWords } from "@/lib/render/markdown";
import { ReviewHandle, type ThemeStats } from "@/lib/schemas";
import { isVerbatim } from "@/lib/validate/checks";
import { defineTool } from "./define-tool";
import { fetchOfficialPage, type FetchedPage } from "./fetch-page";

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(n)));

const brief = (r: RunReview) => ({
  id: r.handle,
  rating: r.rating,
  date: r.reviewedAt.toISOString().slice(0, 10),
  text: `<review id="${r.handle}">${snippet(r.text)}</review>`,
});

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Postgres word-boundary regex matching any of the phrases (case-insensitive via ~*). */
export const phrasesPattern = (phrases: string[]) => `\\m(${phrases.map(escapeRegex).join("|")})\\M`;

/** Counts window reviews mentioning a fee family, and returns all their handles (for evidence checks). */
export async function familyMentions(db: Db, runId: string, family: string): Promise<{ count: number; handles: Set<string> }> {
  const phrases = appConfig.feeKeywordFamilies[family];
  if (!phrases) return { count: 0, handles: new Set() };
  const rows = await db
    .select({ ordinal: runReviews.ordinal })
    .from(runReviews)
    .innerJoin(reviews, eq(runReviews.reviewId, reviews.id))
    .where(and(eq(runReviews.runId, runId), sql`${reviews.textScrubbed} ~* ${phrasesPattern(phrases)}`));
  return { count: rows.length, handles: new Set(rows.map((r) => handleOf(r.ordinal))) };
}

export interface ToolEnv {
  db: Db;
  runId: string;
  /** Latest theme stats, once classification has run. */
  themeStats?: () => Promise<ThemeStats[] | null>;
  /** Pages the Explainer Writer fetched this run (url → page). */
  fetched?: Map<string, FetchedPage>;
  fetchImpl?: typeof fetch;
}

export function reviewStatsTool({ db, runId }: ToolEnv) {
  return defineTool({
    name: "get_review_stats",
    kind: "read",
    description: "Overview of the reviews in this run: totals, rating mix, source mix and reviews per week.",
    input: z.object({}),
    execute: async () => {
      const base = eq(runReviews.runId, runId);
      const [byRating, bySource, byWeek, [totals]] = await Promise.all([
        db.select({ rating: reviews.rating, n: count() }).from(runReviews).innerJoin(reviews, eq(runReviews.reviewId, reviews.id)).where(base).groupBy(reviews.rating).orderBy(reviews.rating),
        db.select({ source: reviews.source, n: count() }).from(runReviews).innerJoin(reviews, eq(runReviews.reviewId, reviews.id)).where(base).groupBy(reviews.source),
        db
          .select({ week: sql<string>`to_char(date_trunc('week', ${reviews.reviewedAt}), 'YYYY-MM-DD')`, n: count() })
          .from(runReviews)
          .innerJoin(reviews, eq(runReviews.reviewId, reviews.id))
          .where(base)
          .groupBy(sql`1`)
          .orderBy(sql`1`),
        db.select({ total: count(), sample: sql<number>`count(*) filter (where ${runReviews.inSample})::int` }).from(runReviews).where(base),
      ]);
      return { total: totals.total, classified_sample: totals.sample, by_rating: byRating, by_source: bySource, per_week: byWeek };
    },
  });
}

export function sampleReviewsTool({ db, runId }: ToolEnv) {
  return defineTool({
    name: "sample_reviews",
    kind: "read",
    description: "A random-looking but repeatable sample of reviews from the classified sample. Optionally filter by star rating.",
    input: z.object({
      n: z.number().int().describe("How many reviews (max 25)"),
      rating: z.number().int().optional().describe("Only this star rating (1–5)"),
      max_rating: z.number().int().optional().describe("Only ratings at or below this (1–5)"),
      offset_seed: z.string().optional().describe("Change this to get a different sample"),
    }),
    execute: async ({ n, rating, max_rating, offset_seed }) => {
      const { rows, total } = await queryRunReviews(db, runId, {
        rating: rating ? clamp(rating, 1, 5) : undefined,
        maxRating: max_rating ? clamp(max_rating, 1, 5) : undefined,
        sampleOnly: true,
        limit: clamp(n, 1, 25),
        order: "shuffled",
        orderSeed: offset_seed?.slice(0, 20),
      });
      return { matching: total, reviews: rows.map(brief) };
    },
  });
}

export function searchReviewsTool({ db, runId }: ToolEnv) {
  return defineTool({
    name: "search_reviews",
    kind: "read",
    description: "Find reviews (whole analysis window) containing any of the given words or phrases, case-insensitive.",
    input: z.object({
      phrases: z.array(z.string()).describe("1–6 words or short phrases"),
      max_rating: z.number().int().optional().describe("Only ratings at or below this (1–5)"),
      limit: z.number().int().optional().describe("How many reviews (default 10, max 15)"),
    }),
    execute: async ({ phrases, max_rating, limit }) => {
      const usable = phrases.map((p) => p.trim().slice(0, 40)).filter((p) => p.length >= 2).slice(0, 6);
      if (usable.length === 0) return { error: "Give at least one word or phrase of 2+ characters." };
      const { rows, total } = await queryRunReviews(db, runId, {
        pattern: phrasesPattern(usable),
        maxRating: max_rating ? clamp(max_rating, 1, 5) : undefined,
        limit: clamp(limit ?? 10, 1, 15),
      });
      return { matching: total, reviews: rows.map(brief) };
    },
  });
}

export function getReviewsTool({ db, runId }: ToolEnv) {
  return defineTool({
    name: "get_reviews",
    kind: "read",
    description: "Full text of specific reviews by id (e.g. R12).",
    input: z.object({ ids: z.array(z.string()).describe('Up to 5 review ids like "R12"') }),
    execute: async ({ ids }) => {
      const rows = await getRunReviews(db, runId, ids.filter((id) => ReviewHandle.safeParse(id).success).slice(0, 5));
      return rows.map((r) => ({ ...brief(r), text: `<review id="${r.handle}">${snippet(r.text, 700)}</review>`, theme: r.themeId }));
    },
  });
}

export function keywordScanTool({ db, runId }: ToolEnv) {
  return defineTool({
    name: "keyword_scan",
    kind: "read",
    description:
      "Counts reviews mentioning each fee/charge keyword family across the whole window, with example reviews. Counts come from code and are exact.",
    input: z.object({
      families: z.array(z.string()).optional().describe("Family names to scan; omit to scan all"),
      examples: z.number().int().optional().describe("Example reviews per family (default 2, max 4)"),
    }),
    execute: async ({ families, examples: requested }) => {
      const examples = clamp(requested ?? 2, 0, 4);
      const names = (families?.length ? families : Object.keys(appConfig.feeKeywordFamilies)).filter(
        (f) => f in appConfig.feeKeywordFamilies,
      );
      const results = [];
      for (const family of names) {
        const pattern = phrasesPattern(appConfig.feeKeywordFamilies[family]);
        const { rows, total } = await queryRunReviews(db, runId, { pattern, limit: examples, order: "shuffled" });
        const neg = await queryRunReviews(db, runId, { pattern, maxRating: 2, limit: 0 });
        results.push({ family, mentions: total, negative_mentions: neg.total, examples: rows.map(brief) });
      }
      return results.sort((a, b) => b.mentions - a.mentions);
    },
  });
}

export function listKnownFeesTool({ db }: ToolEnv) {
  return defineTool({
    name: "list_known_fees",
    kind: "read",
    description: "Fee topics that have verified official sources in the source library.",
    input: z.object({}),
    execute: async () => {
      const rows = await db.select({ topic: sources.feeTopic, n: count() }).from(sources).groupBy(sources.feeTopic);
      return rows.map((r) => ({ fee_topic: r.topic, sources: r.n }));
    },
  });
}

export function themeStatsTool(env: ToolEnv) {
  return defineTool({
    name: "get_theme_stats",
    kind: "read",
    description: "Counts, shares, average rating and rank per theme, computed in code from the classification.",
    input: z.object({}),
    execute: async () => (await env.themeStats?.()) ?? { error: "Themes haven't been classified yet" },
  });
}

export function reviewsByThemeTool({ db, runId }: ToolEnv) {
  return defineTool({
    name: "get_reviews_by_theme",
    kind: "read",
    description: "Classified reviews in one theme (use T0 for Other), lowest ratings first when max_rating is set.",
    input: z.object({
      theme_id: z.string().describe("T1..T5, or T0 for Other"),
      limit: z.number().int().optional().describe("How many reviews (default 6, max 10)"),
      max_rating: z.number().int().optional().describe("Only ratings at or below this (1–5)"),
    }),
    execute: async ({ theme_id, limit, max_rating }) => {
      if (!/^T[0-5]$/.test(theme_id)) return { error: 'theme_id must be T0..T5' };
      const { rows, total } = await queryRunReviews(db, runId, {
        themeId: theme_id,
        maxRating: max_rating ? clamp(max_rating, 1, 5) : undefined,
        limit: clamp(limit ?? 6, 1, 10),
        order: "shuffled",
      });
      return { matching: total, reviews: rows.map((r) => ({ ...brief(r), text: `<review id="${r.handle}">${snippet(r.text, 400)}</review>` })) };
    },
  });
}

export function verifyQuoteTool({ db, runId }: ToolEnv) {
  return defineTool({
    name: "verify_quote",
    kind: "read",
    description: "Checks that a quote is a word-for-word, contiguous span of the review and within the word limit.",
    input: z.object({ review_id: z.string().describe('Review id like "R12"'), text: z.string() }),
    execute: async ({ review_id, text }) => {
      if (!ReviewHandle.safeParse(review_id).success) return { ok: false, reason: 'review_id must look like "R123"' };
      const [review] = await getRunReviews(db, runId, [review_id]);
      if (!review) return { ok: false, reason: `${review_id} is not a review in this run` };
      const words = countWords(text);
      if (!isVerbatim(text, review.text)) return { ok: false, reason: "Not a word-for-word span of the review. Copy it exactly." };
      if (words > appConfig.analysis.maxQuoteWords) {
        return { ok: false, reason: `${words} words; trim to a contiguous span of ≤ ${appConfig.analysis.maxQuoteWords} words` };
      }
      return { ok: true, words, theme: review.themeId };
    },
  });
}

export function countWordsTool() {
  return defineTool({
    name: "count_words",
    kind: "read",
    description: "Counts words in Markdown the same way the validator does.",
    input: z.object({ markdown: z.string() }),
    execute: async ({ markdown }) => ({ words: countWords(markdown.slice(0, 10_000)), limit: appConfig.outputs.pulseMaxWords }),
  });
}

export function sourceLibraryTool({ db }: ToolEnv) {
  return defineTool({
    name: "get_source_library",
    kind: "read",
    description: "Verified official sources and their key facts. Cite these by id.",
    input: z.object({ fee_topic: z.string().optional() }),
    execute: async ({ fee_topic }) => {
      const rows = await db.select().from(sources);
      const wanted = fee_topic?.toLowerCase();
      const matched = wanted ? rows.filter((r) => r.feeTopic.toLowerCase().includes(wanted) || wanted.includes(r.feeTopic.toLowerCase())) : rows;
      return (matched.length ? matched : rows).map((r) => ({
        id: r.id,
        fee_topic: r.feeTopic,
        url: r.url,
        title: r.title,
        verified_at: r.verifiedAt,
        facts: r.facts,
      }));
    },
  });
}

export function fetchOfficialPageTool(env: ToolEnv) {
  return defineTool({
    name: "fetch_official_page",
    kind: "read",
    description: `Fetches an official page (only ${appConfig.officialDomains.join(", ")}) to confirm current figures. Returns plain text.`,
    input: z.object({ url: z.string().describe("An https URL on an official domain") }),
    execute: async ({ url }) => {
      if ((env.fetched?.size ?? 0) >= 4) return { error: "Fetch limit (4 per run) reached; use the source library." };
      try {
        const page = await fetchOfficialPage(url, env.fetchImpl);
        env.fetched?.set(page.url, page);
        return { url: page.url, title: page.title, text: page.text };
      } catch (error) {
        return { error: error instanceof Error ? error.message : String(error) };
      }
    },
  });
}
