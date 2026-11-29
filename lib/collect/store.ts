import { max } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { reviews } from "@/lib/db/schema";
import type { CleanReview, ReviewDataset, ReviewSource } from "./types";

const BATCH_SIZE = 500;

/**
 * Inserts cleaned reviews, skipping ones already stored (same source + source id).
 * Safe to re-run: repeated calls insert nothing new.
 */
export async function insertReviews(db: Db, rows: CleanReview[], dataset: ReviewDataset): Promise<number> {
  let inserted = 0;
  for (let i = 0; i < rows.length; i += BATCH_SIZE) {
    const batch = rows.slice(i, i + BATCH_SIZE).map((r) => ({
      source: r.source,
      sourceReviewId: r.sourceReviewId,
      dataset,
      reviewedAt: r.reviewedAt,
      rating: r.rating,
      textScrubbed: r.textScrubbed,
      appVersion: r.appVersion,
    }));
    const result = await db
      .insert(reviews)
      .values(batch)
      .onConflictDoNothing({ target: [reviews.source, reviews.sourceReviewId] })
      .returning({ id: reviews.id });
    inserted += result.length;
  }
  return inserted;
}

/** Newest stored review date per source, used to fetch incrementally. */
export async function latestReviewDates(db: Db): Promise<Partial<Record<ReviewSource, Date>>> {
  const rows = await db
    .select({ source: reviews.source, latest: max(reviews.reviewedAt) })
    .from(reviews)
    .groupBy(reviews.source);
  return Object.fromEntries(rows.filter((r) => r.latest).map((r) => [r.source, r.latest as Date]));
}
