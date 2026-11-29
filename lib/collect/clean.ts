import { scrubPii } from "./pii";
import type { CleanReview, DropReason, RawReview } from "./types";

export interface CleanResult {
  kept: CleanReview[];
  dropped: Partial<Record<DropReason, number>>;
}

/**
 * English filter: most letters must be Latin script. Hinglish written in Latin script
 * counts as English (a known, accepted limitation); Devanagari and other scripts don't.
 */
export function isMostlyLatin(text: string, threshold = 0.7): boolean {
  const letters = text.match(/\p{L}/gu) ?? [];
  if (letters.length === 0) return false;
  const latin = letters.filter((ch) => /\p{Script=Latin}/u.test(ch)).length;
  return latin / letters.length >= threshold;
}

function dropReason(review: RawReview, seen: Set<string>): DropReason | null {
  const text = review.text.trim();
  if (!text) return "empty_text";
  if (!/\p{L}/u.test(text)) return "no_letters";
  if (!isMostlyLatin(text)) return "non_english";
  if (!Number.isInteger(review.rating) || review.rating < 1 || review.rating > 5) return "bad_rating";
  if (!(review.reviewedAt instanceof Date) || Number.isNaN(review.reviewedAt.getTime())) return "bad_date";
  const key = `${review.source}:${review.sourceReviewId}`;
  if (seen.has(key)) return "duplicate_id";
  seen.add(key);
  return null;
}

/**
 * Applies the drop rules [CL-1] and scrubs PII [CL-2]. Identical texts from different
 * reviews are kept on purpose: "Good app" from many users is real signal, not a duplicate.
 */
export function cleanReviews(reviews: RawReview[]): CleanResult {
  const seen = new Set<string>();
  const kept: CleanReview[] = [];
  const dropped: Partial<Record<DropReason, number>> = {};

  for (const review of reviews) {
    const reason = dropReason(review, seen);
    if (reason) {
      dropped[reason] = (dropped[reason] ?? 0) + 1;
      continue;
    }
    const text = review.text.trim().replace(/\s+/g, " ");
    kept.push({ ...review, text, textScrubbed: scrubPii(text) });
  }
  return { kept, dropped };
}

export function mergeDropCounts(
  ...counts: Partial<Record<DropReason, number>>[]
): Partial<Record<DropReason, number>> {
  const total: Partial<Record<DropReason, number>> = {};
  for (const c of counts) {
    for (const [reason, n] of Object.entries(c) as [DropReason, number][]) {
      total[reason] = (total[reason] ?? 0) + n;
    }
  }
  return total;
}
