import { and, asc, desc, eq, gte, inArray, max, sql } from "drizzle-orm";
import { appConfig } from "@/config/app";
import { windowStart } from "@/lib/collect/collect";
import type { Db } from "@/lib/db/client";
import { artifacts, reviews, runReviews } from "@/lib/db/schema";
import { isAnalyzable, reviewValue } from "./review-filter";
import { stratifiedSample } from "./stats";

export { isAnalyzable };

const INSERT_BATCH = 1000;

export const handleOf = (ordinal: number) => `R${ordinal}`;
export const ordinalOf = (handle: string) => Number(handle.replace(/^R/, ""));

export function snippet(text: string, chars: number = appConfig.analysis.snippetChars): string {
  return text.length <= chars ? text : `${text.slice(0, chars - 1).trimEnd()}…`;
}

export interface RunReviewSet {
  windowStart: Date;
  windowEnd: Date;
  /** Every review in the window. */
  reviewCount: number;
  /** Reviews long enough to analyze (at least `minWords` words). */
  analyzedCount: number;
  /** Reviews left out of themes and quotes (short + generic praise), and their average rating. */
  excludedCount: number;
  excludedShortCount: number;
  excludedGenericCount: number;
  excludedAvgRating: number | null;
  minWords: number;
  /** Reviews actually classified: all analyzable ones, or a stratified sample above the cap. */
  sampleSize: number;
  sampled: boolean;
}

function summarize(all: { text: string; rating: number }[], sampleSize: number, minWords: number) {
  const value = all.map((r) => reviewValue(r.text, minWords));
  const excluded = all.filter((_, i) => value[i] !== "analyze");
  const analyzedCount = all.length - excluded.length;
  const avg = excluded.length ? Math.round((excluded.reduce((t, r) => t + r.rating, 0) / excluded.length) * 10) / 10 : null;
  return {
    reviewCount: all.length,
    analyzedCount,
    excludedCount: excluded.length,
    excludedShortCount: value.filter((v) => v === "short").length,
    excludedGenericCount: value.filter((v) => v === "generic").length,
    excludedAvgRating: avg,
    minWords,
    sampleSize,
    sampled: sampleSize < analyzedCount,
  };
}

/**
 * Snapshots the analysis window for a run: every review in the window gets a short handle
 * (R1, R2, … newest first). Reviews with at least `minWordsForThemes` words are flagged for
 * classification (all of them, or a deterministic stratified sample above the cap); shorter
 * ones stay in the set and the counts but get no theme. Idempotent.
 */
export async function prepareRunReviews(db: Db, runId: string, now: Date): Promise<RunReviewSet> {
  const start = windowStart(now);
  const existing = await db.select({ n: sql<number>`count(*)::int`, s: sql<number>`count(*) filter (where ${runReviews.inSample})::int` })
    .from(runReviews)
    .where(eq(runReviews.runId, runId));
  const minWords = appConfig.analysis.minWordsForThemes;
  if ((existing[0]?.n ?? 0) > 0) {
    const all = await db
      .select({ text: reviews.textScrubbed, rating: reviews.rating })
      .from(runReviews)
      .innerJoin(reviews, eq(reviews.id, runReviews.reviewId))
      .where(eq(runReviews.runId, runId));
    return { windowStart: start, windowEnd: now, ...summarize(all, existing[0].s, minWords) };
  }

  const rows = await db
    .select({ id: reviews.id, reviewedAt: reviews.reviewedAt, rating: reviews.rating, text: reviews.textScrubbed })
    .from(reviews)
    .where(gte(reviews.reviewedAt, start))
    .orderBy(desc(reviews.reviewedAt), asc(reviews.id));

  const analyzable = rows.filter((r) => isAnalyzable(r.text, minWords));
  const sample = new Set(stratifiedSample(analyzable, appConfig.analysis.maxReviewsToClassify, runId).map((r) => r.id));
  const values = rows.map((r, i) => ({ runId, reviewId: r.id, ordinal: i + 1, inSample: sample.has(r.id) }));
  for (let i = 0; i < values.length; i += INSERT_BATCH) {
    await db.insert(runReviews).values(values.slice(i, i + INSERT_BATCH)).onConflictDoNothing();
  }
  return { windowStart: start, windowEnd: now, ...summarize(rows, sample.size, minWords) };
}

export interface RunReview {
  handle: string;
  rating: number;
  reviewedAt: Date;
  source: "play_store" | "app_store";
  text: string;
  themeId: string | null;
  inSample: boolean;
}

const runReviewColumns = {
  ordinal: runReviews.ordinal,
  rating: reviews.rating,
  reviewedAt: reviews.reviewedAt,
  source: reviews.source,
  text: reviews.textScrubbed,
  themeId: runReviews.themeId,
  inSample: runReviews.inSample,
};

type RunReviewRow = { ordinal: number } & Omit<RunReview, "handle">;
const toRunReview = ({ ordinal, ...rest }: RunReviewRow): RunReview => ({ handle: handleOf(ordinal), ...rest });

export async function getRunReviews(db: Db, runId: string, handles: string[]): Promise<RunReview[]> {
  const ordinals = handles.map(ordinalOf).filter((n) => Number.isInteger(n) && n > 0);
  if (ordinals.length === 0) return [];
  const rows = await db
    .select(runReviewColumns)
    .from(runReviews)
    .innerJoin(reviews, eq(runReviews.reviewId, reviews.id))
    .where(and(eq(runReviews.runId, runId), inArray(runReviews.ordinal, ordinals)));
  return rows.map(toRunReview);
}

export async function getSampleReviews(db: Db, runId: string): Promise<RunReview[]> {
  const rows = await db
    .select(runReviewColumns)
    .from(runReviews)
    .innerJoin(reviews, eq(runReviews.reviewId, reviews.id))
    .where(and(eq(runReviews.runId, runId), eq(runReviews.inSample, true)))
    .orderBy(asc(runReviews.ordinal));
  return rows.map(toRunReview);
}

/** Generic filtered query used by the agents' read tools. */
export async function queryRunReviews(
  db: Db,
  runId: string,
  opts: { pattern?: string; rating?: number; maxRating?: number; themeId?: string; sampleOnly?: boolean; limit: number; order?: "recent" | "shuffled"; orderSeed?: string },
): Promise<{ rows: RunReview[]; total: number }> {
  const conditions = [eq(runReviews.runId, runId)];
  if (opts.pattern) conditions.push(sql`${reviews.textScrubbed} ~* ${opts.pattern}`);
  if (opts.rating) conditions.push(eq(reviews.rating, opts.rating));
  if (opts.maxRating) conditions.push(sql`${reviews.rating} <= ${opts.maxRating}`);
  if (opts.themeId) conditions.push(eq(runReviews.themeId, opts.themeId));
  if (opts.sampleOnly) conditions.push(eq(runReviews.inSample, true));
  const where = and(...conditions);
  const seed = opts.orderSeed ? `${runId}:${opts.orderSeed}` : runId;
  const order = opts.order === "shuffled" ? sql`md5(${runReviews.reviewId}::text || ${seed})` : asc(runReviews.ordinal);

  const [rows, [{ total }]] = await Promise.all([
    db.select(runReviewColumns).from(runReviews).innerJoin(reviews, eq(runReviews.reviewId, reviews.id)).where(where).orderBy(order).limit(opts.limit),
    db.select({ total: sql<number>`count(*)::int` }).from(runReviews).innerJoin(reviews, eq(runReviews.reviewId, reviews.id)).where(where),
  ]);
  return { rows: rows.map(toRunReview), total };
}

/** Writes theme assignments for a batch of sampled reviews. */
export async function saveAssignments(db: Db, runId: string, assignments: { handle: string; themeId: string }[]): Promise<void> {
  if (assignments.length === 0) return;
  const values = sql.join(
    assignments.map((a) => sql`(${ordinalOf(a.handle)}::int, ${a.themeId}::text)`),
    sql`, `,
  );
  await db.execute(sql`
    UPDATE ${runReviews} AS rr SET theme_id = v.theme_id
    FROM (VALUES ${values}) AS v(ordinal, theme_id)
    WHERE rr.run_id = ${runId} AND rr.ordinal = v.ordinal`);
}

export async function clearAssignments(db: Db, runId: string): Promise<void> {
  await db.update(runReviews).set({ themeId: null }).where(eq(runReviews.runId, runId));
}

// ---------- Artifacts ----------

export async function saveArtifact(db: Db, runId: string, kind: string, json: unknown): Promise<number> {
  const [row] = await db
    .select({ v: max(artifacts.version) })
    .from(artifacts)
    .where(and(eq(artifacts.runId, runId), eq(artifacts.kind, kind)));
  const version = (row?.v ?? 0) + 1;
  await db.insert(artifacts).values({ runId, kind, version, json });
  return version;
}

export async function loadArtifact<T>(db: Db, runId: string, kind: string): Promise<T | null> {
  const [row] = await db
    .select({ json: artifacts.json })
    .from(artifacts)
    .where(and(eq(artifacts.runId, runId), eq(artifacts.kind, kind)))
    .orderBy(desc(artifacts.version))
    .limit(1);
  return (row?.json as T) ?? null;
}
