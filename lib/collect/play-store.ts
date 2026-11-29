import gplay, { type IReviewsItem } from "google-play-scraper";
import type { FetchResult, RawReview } from "./types";

const PAGE_SIZE = 150;
/**
 * `gplay.sort.NEWEST` at runtime. The package's typings declare the default export's `sort`
 * as an enum *value* rather than the enum object, so the member isn't reachable in TypeScript.
 */
const SORT_NEWEST = (gplay.sort as unknown as { NEWEST: number }).NEWEST;
const PAGE_TIMEOUT_MS = 20_000;

/** Maps a scraped item to our shape. Reviewer name, avatar and profile URL are deliberately dropped. */
export function mapPlayReview(item: IReviewsItem): RawReview {
  return {
    source: "play_store",
    sourceReviewId: item.id,
    reviewedAt: new Date(item.date),
    rating: item.score,
    text: item.text ?? "",
    appVersion: item.version || null,
  };
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`timed out after ${ms} ms`)), ms)),
  ]);
}

type ReviewsFn = typeof gplay.reviews;

export async function fetchPlayStoreReviews(opts: {
  appId: string;
  country: string;
  lang: string;
  since: Date;
  maxPages: number;
  reviewsImpl?: ReviewsFn;
}): Promise<FetchResult> {
  const fetchPage = opts.reviewsImpl ?? gplay.reviews;
  const reviews: RawReview[] = [];
  const warnings: string[] = [];
  let token: string | undefined;

  for (let page = 1; page <= opts.maxPages; page++) {
    let result: Awaited<ReturnType<ReviewsFn>>;
    try {
      result = await withTimeout(
        fetchPage({
          appId: opts.appId,
          country: opts.country,
          lang: opts.lang,
          sort: SORT_NEWEST as never,
          num: PAGE_SIZE,
          paginate: true,
          nextPaginationToken: token,
        }),
        PAGE_TIMEOUT_MS,
      );
    } catch (error) {
      warnings.push(`Play Store page ${page}: ${error instanceof Error ? error.message : String(error)}`);
      break;
    }

    const pageReviews = result.data.map(mapPlayReview);
    reviews.push(...pageReviews.filter((r) => r.reviewedAt >= opts.since));
    const reachedCutoff = pageReviews.some((r) => r.reviewedAt < opts.since);
    token = result.nextPaginationToken;
    if (reachedCutoff || !token || pageReviews.length === 0) return { reviews, warnings };
  }

  warnings.push(`Play Store: stopped at the ${opts.maxPages}-page limit before reaching ${opts.since.toISOString()}`);
  return { reviews, warnings };
}
