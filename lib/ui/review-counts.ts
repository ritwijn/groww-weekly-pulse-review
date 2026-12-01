import type { Insights } from "@/lib/schemas";

const n = (x: number) => x.toLocaleString("en-IN");

/**
 * How many reviews the analysis used, in plain words. Runs before the short-review filter have
 * no `analyzed_count`, so they fall back to the old sample wording.
 */
export function reviewCounts(ins: Pick<Insights, "review_count" | "sample_size" | "sampled" | "analyzed_count" | "excluded_count" | "excluded_avg_rating" | "min_words">) {
  if (ins.analyzed_count == null) {
    return {
      short: ins.sampled ? `${n(ins.sample_size)} sampled` : `${n(ins.review_count)} reviews`,
      long: ins.sampled ? `Shares are estimates from a stratified sample of ${n(ins.sample_size)} of ${n(ins.review_count)} reviews.` : `Based on all ${n(ins.review_count)} reviews.`,
    };
  }
  const analyzed = ins.sampled ? `${n(ins.sample_size)} of ${n(ins.analyzed_count)}` : n(ins.analyzed_count);
  const excluded = ins.excluded_count ?? 0;
  const avg = ins.excluded_avg_rating != null ? `, avg ${ins.excluded_avg_rating}★` : "";
  return {
    short: `${analyzed} analyzed · ${n(excluded)} short excluded`,
    long:
      `Analyzed ${analyzed} reviews with ${ins.min_words ?? 4}+ words. ` +
      `${n(excluded)} shorter reviews (like "good" or "nice app"${avg}) were excluded from themes and quotes. ` +
      `${n(ins.review_count)} reviews in the window in total.` +
      (ins.sampled ? " Shares are estimates from a stratified sample." : ""),
  };
}
