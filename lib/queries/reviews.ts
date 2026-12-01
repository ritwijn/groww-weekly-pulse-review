import "server-only";
import { and, count, desc, eq, gte, ilike, max, min, sql, type SQL } from "drizzle-orm";
import { appConfig } from "@/config/app";
import { windowStart } from "@/lib/collect/collect";
import type { ReviewDataset, ReviewSource } from "@/lib/collect/types";
import { db, schema } from "@/lib/db";
import { phrasesPattern } from "@/lib/tools/review-tools";

const { reviews, runReviews } = schema;

export interface ReviewSummary {
  total: number;
  bySource: Record<ReviewSource, number>;
  byDataset: Record<ReviewDataset, number>;
  window: { start: Date; end: Date; weeks: number; count: number };
  oldest: Date | null;
  newest: Date | null;
  lastCollectedAt: Date | null;
}

/** Data summary line on the dashboard [UX-1]. */
export async function getReviewSummary(now: Date = new Date()): Promise<ReviewSummary> {
  const start = windowStart(now);
  const [bySourceRows, byDatasetRows, [agg], [windowAgg]] = await Promise.all([
    db().select({ source: reviews.source, n: count() }).from(reviews).groupBy(reviews.source),
    db().select({ dataset: reviews.dataset, n: count() }).from(reviews).groupBy(reviews.dataset),
    db()
      .select({
        oldest: min(reviews.reviewedAt),
        newest: max(reviews.reviewedAt),
        lastCollectedAt: max(reviews.fetchedAt),
      })
      .from(reviews),
    db().select({ n: count() }).from(reviews).where(gte(reviews.reviewedAt, start)),
  ]);

  const bySource = { play_store: 0, app_store: 0 } as Record<ReviewSource, number>;
  for (const r of bySourceRows) bySource[r.source] = r.n;
  const byDataset = { seed: 0, scraped: 0 } as Record<ReviewDataset, number>;
  for (const r of byDatasetRows) byDataset[r.dataset] = r.n;

  return {
    total: bySource.play_store + bySource.app_store,
    bySource,
    byDataset,
    window: { start, end: now, weeks: appConfig.analysis.windowWeeks, count: windowAgg?.n ?? 0 },
    oldest: agg?.oldest ?? null,
    newest: agg?.newest ?? null,
    lastCollectedAt: agg?.lastCollectedAt ?? null,
  };
}

export interface ReviewFilters {
  source?: ReviewSource;
  dataset?: ReviewDataset;
  rating?: number;
  q?: string;
  page: number;
}

export const REVIEWS_PAGE_SIZE = 15;

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export async function listReviews(filters: ReviewFilters) {
  const conditions: SQL[] = [];
  if (filters.source) conditions.push(eq(reviews.source, filters.source));
  if (filters.dataset) conditions.push(eq(reviews.dataset, filters.dataset));
  if (filters.rating) conditions.push(eq(reviews.rating, filters.rating));
  if (filters.q) conditions.push(ilike(reviews.textScrubbed, `%${escapeLike(filters.q)}%`));
  const where = conditions.length ? and(...conditions) : undefined;

  const [rows, [{ total }]] = await Promise.all([
    db()
      .select({
        id: reviews.id,
        source: reviews.source,
        dataset: reviews.dataset,
        reviewedAt: reviews.reviewedAt,
        rating: reviews.rating,
        text: reviews.textScrubbed,
        appVersion: reviews.appVersion,
      })
      .from(reviews)
      .where(where)
      .orderBy(desc(reviews.reviewedAt))
      .limit(REVIEWS_PAGE_SIZE)
      .offset((filters.page - 1) * REVIEWS_PAGE_SIZE),
    db().select({ total: count() }).from(reviews).where(where),
  ]);
  return { rows, total };
}

export const EXPORT_SETS = ["all", "seed", "scraped", "window", "run"] as const;
export type ExportSet = (typeof EXPORT_SETS)[number];

export interface ExportRow extends Record<string, unknown> {
  source_review_id: string;
  source: ReviewSource;
  dataset: ReviewDataset;
  reviewed_at: Date;
  rating: number;
  text: string;
  app_version: string | null;
  theme_id?: string | null;
}

const exportColumns = {
  source_review_id: reviews.sourceReviewId,
  source: reviews.source,
  dataset: reviews.dataset,
  reviewed_at: reviews.reviewedAt,
  rating: reviews.rating,
  text: reviews.textScrubbed,
  app_version: reviews.appVersion,
};

/** Rows for the public CSV downloads [RC-7]. Only scrubbed text is ever exported. */
export async function exportReviews(set: ExportSet, runId?: string, now: Date = new Date()): Promise<ExportRow[]> {
  if (set === "run") {
    if (!runId) return [];
    return db()
      .select({ ...exportColumns, theme_id: runReviews.themeId })
      .from(runReviews)
      .innerJoin(reviews, eq(runReviews.reviewId, reviews.id))
      .where(eq(runReviews.runId, runId))
      .orderBy(desc(reviews.reviewedAt));
  }
  const where =
    set === "seed"
      ? eq(reviews.dataset, "seed")
      : set === "scraped"
        ? eq(reviews.dataset, "scraped")
        : set === "window"
          ? gte(reviews.reviewedAt, windowStart(now))
          : undefined;
  return db().select(exportColumns).from(reviews).where(where).orderBy(desc(reviews.reviewedAt));
}

/** Exact per-family mention counts over the analysis window (the "fee keyword radar"). */
export async function feeFamilyCounts(now: Date = new Date()) {
  const start = windowStart(now);
  const entries = Object.entries(appConfig.feeKeywordFamilies);
  const rows = await Promise.all(
    entries.map(async ([family, phrases]) => {
      const [r] = await db()
        .select({
          n: count(),
          neg: sql<number>`count(*) filter (where ${reviews.rating} <= 2)::int`,
        })
        .from(reviews)
        .where(and(gte(reviews.reviewedAt, start), sql`${reviews.textScrubbed} ~* ${phrasesPattern(phrases)}`));
      return { family, phrases, count: r?.n ?? 0, negative: r?.neg ?? 0 };
    }),
  );
  return rows.sort((a, b) => b.count - a.count);
}

/** How many stored reviews had personal details redacted. */
export async function redactedReviewCount(): Promise<number> {
  const [r] = await db().select({ n: count() }).from(reviews).where(sql`${reviews.textScrubbed} like '%[REDACTED]%'`);
  return r?.n ?? 0;
}

export async function ratingCounts(): Promise<Record<number, number>> {
  const rows = await db().select({ rating: reviews.rating, n: count() }).from(reviews).groupBy(reviews.rating);
  return Object.fromEntries(rows.map((r) => [r.rating, r.n]));
}

/** Recent reviews with real content, for the review tape on the home page (public data, scrubbed). */
export async function tapeReviews(limit = 28): Promise<{ id: string; rating: number; text: string; source: ReviewSource }[]> {
  const { reviews } = schema;
  const rows = await db()
    .select({ id: reviews.id, rating: reviews.rating, text: reviews.textScrubbed, source: reviews.source })
    .from(reviews)
    .where(sql`array_length(regexp_split_to_array(trim(${reviews.textScrubbed}), E'\\\\s+'), 1) between 6 and 30`)
    .orderBy(desc(reviews.reviewedAt))
    .limit(limit * 4);
  const { isAnalyzable } = await import("@/lib/analysis/review-filter");
  return rows.filter((r) => isAnalyzable(r.text)).slice(0, limit);
}
