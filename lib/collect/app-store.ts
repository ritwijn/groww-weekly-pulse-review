import type { FetchResult, RawReview } from "./types";

/** Apple's public reviews feed returns at most 10 pages of 50 reviews (~500 most recent). */
const MAX_PAGES = 10;
const PAGE_TIMEOUT_MS = 20_000;

// The feed only works with this exact casing ("sortBy=mostRecent"); lowercase returns nothing.
const feedUrl = (appId: number, country: string, page: number) =>
  `https://itunes.apple.com/${country}/rss/customerreviews/page=${page}/id=${appId}/sortBy=mostRecent/json`;

interface FeedEntry {
  id?: { label?: string };
  updated?: { label?: string };
  "im:rating"?: { label?: string };
  "im:version"?: { label?: string };
  title?: { label?: string };
  content?: { label?: string };
}

/** Maps one feed page to reviews. The first entry of older feeds can be app metadata (no rating); it's skipped. */
export function parseAppStoreFeed(json: unknown): RawReview[] {
  const entries = (json as { feed?: { entry?: FeedEntry | FeedEntry[] } })?.feed?.entry;
  const list = Array.isArray(entries) ? entries : entries ? [entries] : [];
  return list
    .filter((e) => e["im:rating"]?.label && e.id?.label)
    .map((e) => {
      const title = e.title?.label?.trim() ?? "";
      const body = e.content?.label?.trim() ?? "";
      return {
        source: "app_store" as const,
        sourceReviewId: e.id!.label!,
        reviewedAt: new Date(e.updated?.label ?? ""),
        rating: Number(e["im:rating"]!.label),
        // App Store reviews have a separate title; it often carries the complaint, so keep it.
        text: title && body && !body.startsWith(title) ? `${title}. ${body}` : body || title,
        appVersion: e["im:version"]?.label ?? null,
      };
    });
}

export async function fetchAppStoreReviews(opts: {
  appId: number;
  country: string;
  since: Date;
  fetchImpl?: typeof fetch;
}): Promise<FetchResult> {
  const doFetch = opts.fetchImpl ?? fetch;
  const reviews: RawReview[] = [];
  const warnings: string[] = [];

  for (let page = 1; page <= MAX_PAGES; page++) {
    let json: unknown;
    try {
      const res = await doFetch(feedUrl(opts.appId, opts.country, page), {
        headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0 (compatible; review-pulse/1.0)" },
        signal: AbortSignal.timeout(PAGE_TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      json = await res.json();
    } catch (error) {
      warnings.push(`App Store page ${page}: ${error instanceof Error ? error.message : String(error)}`);
      break;
    }

    const pageReviews = parseAppStoreFeed(json);
    if (pageReviews.length === 0) break;
    reviews.push(...pageReviews.filter((r) => r.reviewedAt >= opts.since));
    // Pages are newest-first; stop once a page reaches past the cutoff.
    if (pageReviews.some((r) => r.reviewedAt < opts.since)) break;
  }
  return { reviews, warnings };
}
