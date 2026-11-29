import { like } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { collectReviews, type Fetchers } from "@/lib/collect/collect";
import type { RawReview } from "@/lib/collect/types";
import { createDb } from "@/lib/db/client";
import { reviews } from "@/lib/db/schema";

/**
 * Runs against a real Postgres when TEST_DATABASE_URL is set (e.g. the Neon dev database).
 * Uses ids prefixed "itest-" and deletes them afterwards. Skipped in CI.
 */
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("collectReviews (integration)", () => {
  const db = createDb(url ?? "postgresql://unused");
  const now = new Date();
  const recent = (daysAgo: number) => new Date(now.getTime() - daysAgo * 86_400_000);
  const raw = (source: RawReview["source"], id: string, text: string): RawReview => ({
    source,
    sourceReviewId: `itest-${id}`,
    reviewedAt: recent(1),
    rating: 2,
    text,
    appVersion: null,
  });

  const cleanup = () => db.delete(reviews).where(like(reviews.sourceReviewId, "itest-%"));
  beforeAll(cleanup);
  afterAll(cleanup);

  it("stores cleaned reviews, keeps going when one store fails, and is idempotent", async () => {
    const fetchers: Fetchers = {
      play_store: async () => ({
        reviews: [raw("play_store", "p1", "call me 9876543210"), raw("play_store", "p2", "बहुत अच्छा")],
        warnings: [],
      }),
      app_store: async () => {
        throw new Error("feed unavailable");
      },
    };

    const first = await collectReviews(db, { now, fetchers });
    expect(first.perSource.play_store).toMatchObject({ fetched: 2, kept: 1, inserted: 1 });
    expect(first.perSource.app_store.warnings).toEqual(["feed unavailable"]);
    expect(first.dropped).toEqual({ non_english: 1 });

    const stored = await db.select().from(reviews).where(like(reviews.sourceReviewId, "itest-%"));
    expect(stored).toHaveLength(1);
    expect(stored[0].textScrubbed).toBe("call me [REDACTED]");
    expect(stored[0].dataset).toBe("scraped");

    const second = await collectReviews(db, { now, fetchers });
    expect(second.totalInserted).toBe(0);
  });
});
