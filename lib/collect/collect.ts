import { appConfig } from "@/config/app";
import type { Db } from "@/lib/db/client";
import { fetchAppStoreReviews } from "./app-store";
import { cleanReviews, mergeDropCounts } from "./clean";
import { fetchPlayStoreReviews } from "./play-store";
import { insertReviews, latestReviewDates } from "./store";
import type { CollectionReport, FetchResult, ReviewDataset, ReviewSource, SourceReport } from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Re-fetch a day before the newest stored review, to catch late-indexed reviews. Duplicates are skipped. */
const OVERLAP_MS = DAY_MS;
/** Enough for ~12 weeks of Groww Play Store reviews (~150 per page, ~100/day). */
const PLAY_MAX_PAGES = 80;

export function windowStart(now: Date, weeks: number = appConfig.analysis.windowWeeks): Date {
  return new Date(now.getTime() - weeks * 7 * DAY_MS);
}

export function fetchSince(now: Date, latest: Date | undefined): Date {
  const start = windowStart(now);
  if (!latest) return start;
  const fromLatest = new Date(latest.getTime() - OVERLAP_MS);
  return fromLatest > start ? fromLatest : start;
}

export interface Fetchers {
  play_store: (since: Date) => Promise<FetchResult>;
  app_store: (since: Date) => Promise<FetchResult>;
}

export const defaultFetchers: Fetchers = {
  play_store: (since) =>
    fetchPlayStoreReviews({
      appId: appConfig.stores.playStore.appId,
      country: appConfig.stores.playStore.country,
      lang: appConfig.stores.playStore.lang,
      since,
      maxPages: PLAY_MAX_PAGES,
    }),
  app_store: (since) =>
    fetchAppStoreReviews({
      appId: appConfig.stores.appStore.appId,
      country: appConfig.stores.appStore.country,
      since,
    }),
};

const enabled: Record<ReviewSource, boolean> = {
  play_store: appConfig.stores.playStore.enabled,
  app_store: appConfig.stores.appStore.enabled,
};

/**
 * Fetches new reviews from both stores, cleans them, and stores them.
 * A failure in one store is recorded as a warning and never blocks the other [RC-3, RC-8].
 */
export async function collectReviews(
  db: Db,
  opts: { now?: Date; dataset?: ReviewDataset; fetchers?: Fetchers } = {},
): Promise<CollectionReport> {
  const now = opts.now ?? new Date();
  const fetchers = opts.fetchers ?? defaultFetchers;
  const dataset = opts.dataset ?? "scraped";
  const latest = await latestReviewDates(db);
  const sources: ReviewSource[] = ["play_store", "app_store"];

  const results = await Promise.all(
    sources.map(async (source): Promise<[ReviewSource, SourceReport, Record<string, number>]> => {
      if (!enabled[source]) {
        return [source, { enabled: false, fetched: 0, kept: 0, inserted: 0, warnings: [] }, {}];
      }
      try {
        const { reviews, warnings } = await fetchers[source](fetchSince(now, latest[source]));
        const { kept, dropped } = cleanReviews(reviews);
        const inserted = await insertReviews(db, kept, dataset);
        return [source, { enabled: true, fetched: reviews.length, kept: kept.length, inserted, warnings }, dropped];
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return [source, { enabled: true, fetched: 0, kept: 0, inserted: 0, warnings: [message] }, {}];
      }
    }),
  );

  const perSource = Object.fromEntries(results.map(([s, r]) => [s, r])) as Record<ReviewSource, SourceReport>;
  return {
    startedAt: now.toISOString(),
    finishedAt: new Date().toISOString(),
    perSource,
    dropped: mergeDropCounts(...results.map(([, , d]) => d)),
    totalInserted: results.reduce((sum, [, r]) => sum + r.inserted, 0),
  };
}
