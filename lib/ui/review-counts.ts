import type { Insights } from "@/lib/schemas";

const n = (x: number) => x.toLocaleString("en-IN");

/**
 * How many reviews the analysis used, in plain words. Runs before the short-review filter have
 * no `analyzed_count`, so they fall back to the old sample wording.
 */
export function reviewCounts(
  ins: Pick<Insights, "review_count" | "sample_size" | "sampled" | "analyzed_count" | "excluded_count" | "excluded_short_count" | "excluded_generic_count" | "excluded_avg_rating" | "min_words">,
) {
  if (ins.analyzed_count == null) {
    return {
      short: ins.sampled ? `${n(ins.sample_size)} sampled` : `${n(ins.review_count)} reviews`,
      long: ins.sampled ? `Shares are estimates from a stratified sample of ${n(ins.sample_size)} of ${n(ins.review_count)} reviews.` : `Based on all ${n(ins.review_count)} reviews.`,
    };
  }
  const analyzed = ins.sampled ? `${n(ins.sample_size)} of ${n(ins.analyzed_count)}` : n(ins.analyzed_count);
  const excluded = ins.excluded_count ?? 0;
  const avg = ins.excluded_avg_rating != null ? ` (avg ${ins.excluded_avg_rating}★)` : "";
  const parts =
    ins.excluded_short_count != null
      ? [
          `${n(ins.excluded_short_count)} too short (under ${ins.min_words ?? 4} real words, like "good" or "nice app 👍")`,
          ...(ins.excluded_generic_count ? [`${n(ins.excluded_generic_count)} generic praise with nothing specific (like "best app for trading")`] : []),
        ].join(" and ")
      : `${n(excluded)} shorter than ${ins.min_words ?? 4} words`;
  return {
    short: `${analyzed} analyzed · ${n(excluded)} excluded`,
    long:
      `Analyzed ${analyzed} of ${n(ins.review_count)} reviews in the window. ` +
      `Excluded ${n(excluded)}${avg}: ${parts}. They still count toward totals and ratings.` +
      (ins.sampled ? " Shares are estimates from a stratified sample." : ""),
  };
}
