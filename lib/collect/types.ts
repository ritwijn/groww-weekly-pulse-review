export type ReviewSource = "play_store" | "app_store";
export type ReviewDataset = "seed" | "scraped";

/** A review as fetched from a store, before cleaning. Reviewer names are never captured. */
export interface RawReview {
  source: ReviewSource;
  sourceReviewId: string;
  reviewedAt: Date;
  rating: number;
  text: string;
  appVersion: string | null;
}

/** A review that passed cleaning; `text` is PII-scrubbed. */
export interface CleanReview extends RawReview {
  textScrubbed: string;
}

export type DropReason =
  | "empty_text"
  | "no_letters"
  | "non_english"
  | "bad_rating"
  | "bad_date"
  | "duplicate_id";

export interface FetchResult {
  reviews: RawReview[];
  warnings: string[];
}

export interface SourceReport {
  enabled: boolean;
  fetched: number;
  kept: number;
  inserted: number;
  warnings: string[];
}

export interface CollectionReport {
  startedAt: string;
  finishedAt: string;
  perSource: Record<ReviewSource, SourceReport>;
  dropped: Partial<Record<DropReason, number>>;
  totalInserted: number;
}
