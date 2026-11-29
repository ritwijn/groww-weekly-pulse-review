/**
 * Builds the initial dataset: ~12 weeks of Groww reviews from both stores, cleaned and
 * PII-scrubbed, written to data/reviews.seed.csv (committed, and downloadable in the app).
 *
 * Run locally (developer only): npm run backfill
 * Then load it into a database with: npm run db:seed
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { cleanReviews, mergeDropCounts } from "../lib/collect/clean";
import { defaultFetchers, windowStart } from "../lib/collect/collect";
import { toCsv } from "../lib/csv";

export const SEED_CSV_PATH = "data/reviews.seed.csv";

async function main() {
  const since = windowStart(new Date());
  console.log(`Fetching reviews since ${since.toISOString()} …`);

  const [play, app] = await Promise.all([defaultFetchers.play_store(since), defaultFetchers.app_store(since)]);
  for (const w of [...play.warnings, ...app.warnings]) console.warn(`warning: ${w}`);

  const playClean = cleanReviews(play.reviews);
  const appClean = cleanReviews(app.reviews);
  const rows = [...playClean.kept, ...appClean.kept]
    .sort((a, b) => b.reviewedAt.getTime() - a.reviewedAt.getTime())
    .map((r) => ({
      source: r.source,
      source_review_id: r.sourceReviewId,
      reviewed_at: r.reviewedAt,
      rating: r.rating,
      text: r.textScrubbed,
      app_version: r.appVersion,
    }));

  mkdirSync("data", { recursive: true });
  writeFileSync(
    SEED_CSV_PATH,
    toCsv(rows, ["source", "source_review_id", "reviewed_at", "rating", "text", "app_version"]),
  );

  const oldest = rows.at(-1)?.reviewed_at.toISOString().slice(0, 10);
  const newest = rows[0]?.reviewed_at.toISOString().slice(0, 10);
  console.log(
    JSON.stringify(
      {
        file: SEED_CSV_PATH,
        rows: rows.length,
        playStore: { fetched: play.reviews.length, kept: playClean.kept.length },
        appStore: { fetched: app.reviews.length, kept: appClean.kept.length },
        dropped: mergeDropCounts(playClean.dropped, appClean.dropped),
        range: `${oldest} → ${newest}`,
      },
      null,
      2,
    ),
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
