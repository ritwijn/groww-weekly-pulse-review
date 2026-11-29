/**
 * Loads the initial dataset (data/reviews.seed.csv) into the database as `dataset = 'seed'`.
 * Idempotent: reviews already stored are skipped. Developer-only; the app has no upload.
 *
 * Usage: npm run db:seed            (uses DATABASE_URL from .env.local)
 *        DATABASE_URL=... npm run db:seed
 */
import { existsSync, readFileSync } from "node:fs";
import { config } from "dotenv";
import { z } from "zod";
import { scrubPii } from "../lib/collect/pii";
import { insertReviews } from "../lib/collect/store";
import type { CleanReview } from "../lib/collect/types";
import { parseCsv } from "../lib/csv";
import { createDb } from "../lib/db/client";
import { sources } from "../lib/db/schema";

config({ path: ".env.local", quiet: true });

const SEED_CSV_PATH = "data/reviews.seed.csv";
const SOURCES_PATH = "data/sources.seed.json";

const SourceRow = z.object({
  id: z.string().min(1),
  fee_topic: z.string().min(1),
  url: z.string().url().startsWith("https://"),
  title: z.string().min(1),
  publisher: z.string().min(1),
  verified_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  facts: z.array(z.string().min(1)).min(1),
});

const SeedRow = z.object({
  source: z.enum(["play_store", "app_store"]),
  source_review_id: z.string().min(1),
  reviewed_at: z.string().datetime(),
  rating: z.coerce.number().int().min(1).max(5),
  text: z.string().min(1),
  app_version: z.string().optional(),
});

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  if (!existsSync(SEED_CSV_PATH)) throw new Error(`${SEED_CSV_PATH} not found. Run: npm run backfill`);

  const rows = parseCsv<Record<string, string>>(readFileSync(SEED_CSV_PATH, "utf8")).map((raw, i) => {
    const parsed = SeedRow.safeParse(raw);
    if (!parsed.success) throw new Error(`Row ${i + 2}: ${parsed.error.issues[0]?.message}`);
    return parsed.data;
  });

  const reviews: CleanReview[] = rows.map((r) => ({
    source: r.source,
    sourceReviewId: r.source_review_id,
    reviewedAt: new Date(r.reviewed_at),
    rating: r.rating,
    text: r.text,
    // Already scrubbed by the backfill; scrubbing again is cheap insurance for hand-edited files.
    textScrubbed: scrubPii(r.text),
    appVersion: r.app_version || null,
  }));

  const db = createDb(url);
  const inserted = await insertReviews(db, reviews, "seed");
  console.log(`Seed reviews: ${rows.length} in file, ${inserted} newly inserted, ${rows.length - inserted} already present.`);

  // The source library is curated by hand; re-seeding updates entries in place.
  const library = z.array(SourceRow).parse(JSON.parse(readFileSync(SOURCES_PATH, "utf8")));
  for (const s of library) {
    const values = {
      id: s.id,
      feeTopic: s.fee_topic,
      url: s.url,
      title: s.title,
      publisher: s.publisher,
      facts: s.facts,
      verifiedAt: s.verified_at,
    };
    await db.insert(sources).values(values).onConflictDoUpdate({ target: sources.id, set: values });
  }
  console.log(`Source library: ${library.length} official sources upserted.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
