import { describe, expect, it } from "vitest";
import { cleanReviews, isMostlyLatin, mergeDropCounts } from "@/lib/collect/clean";
import type { RawReview } from "@/lib/collect/types";

const base: RawReview = {
  source: "play_store",
  sourceReviewId: "r1",
  reviewedAt: new Date("2026-11-20T10:00:00Z"),
  rating: 2,
  text: "DP charges deducted on every sell, nobody told me",
  appVersion: "5.12.0",
};

const review = (overrides: Partial<RawReview>): RawReview => ({ ...base, ...overrides });

describe("cleanReviews", () => {
  it("keeps a valid review and normalizes whitespace", () => {
    const { kept, dropped } = cleanReviews([review({ text: "  too   many\ncharges  " })]);
    expect(kept).toHaveLength(1);
    expect(kept[0].text).toBe("too many charges");
    expect(dropped).toEqual({});
  });

  it("applies each drop rule with a counted reason", () => {
    const { kept, dropped } = cleanReviews([
      review({ sourceReviewId: "a", text: "   " }),
      review({ sourceReviewId: "b", text: "👍👍👍" }),
      review({ sourceReviewId: "c", text: "बहुत अच्छा ऐप है" }),
      review({ sourceReviewId: "d", rating: 0 }),
      review({ sourceReviewId: "e", rating: 6 }),
      review({ sourceReviewId: "f", reviewedAt: new Date("not a date") }),
      review({ sourceReviewId: "g" }),
      review({ sourceReviewId: "g" }),
    ]);
    expect(kept.map((r) => r.sourceReviewId)).toEqual(["g"]);
    expect(dropped).toEqual({
      empty_text: 1,
      no_letters: 1,
      non_english: 1,
      bad_rating: 2,
      bad_date: 1,
      duplicate_id: 1,
    });
  });

  it("treats the same id from different sources as different reviews", () => {
    const { kept } = cleanReviews([review({}), review({ source: "app_store" })]);
    expect(kept).toHaveLength(2);
  });

  it("keeps identical texts from different reviewers", () => {
    const { kept } = cleanReviews([
      review({ sourceReviewId: "x", text: "Good app" }),
      review({ sourceReviewId: "y", text: "Good app" }),
    ]);
    expect(kept).toHaveLength(2);
  });

  it("scrubs PII into textScrubbed", () => {
    const { kept } = cleanReviews([review({ text: "call me on 9876543210" })]);
    expect(kept[0].textScrubbed).toBe("call me on [REDACTED]");
  });
});

describe("isMostlyLatin", () => {
  it("accepts English and Hinglish in Latin script", () => {
    expect(isMostlyLatin("Worst app ever")).toBe(true);
    expect(isMostlyLatin("bahut charges kaat liye bhai")).toBe(true);
  });
  it("rejects Devanagari and text without letters", () => {
    expect(isMostlyLatin("पैसे कट गए")).toBe(false);
    expect(isMostlyLatin("12345 !!!")).toBe(false);
  });
});

describe("mergeDropCounts", () => {
  it("sums counts per reason", () => {
    expect(mergeDropCounts({ empty_text: 1 }, { empty_text: 2, non_english: 1 })).toEqual({
      empty_text: 3,
      non_english: 1,
    });
  });
});
