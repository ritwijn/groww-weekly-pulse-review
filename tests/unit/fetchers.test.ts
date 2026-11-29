import { readFileSync } from "node:fs";
import type { IReviewsItem } from "google-play-scraper";
import { describe, expect, it } from "vitest";
import { fetchAppStoreReviews, parseAppStoreFeed } from "@/lib/collect/app-store";
import { fetchPlayStoreReviews, mapPlayReview } from "@/lib/collect/play-store";

const feed = JSON.parse(readFileSync("tests/fixtures/app-store-feed.json", "utf8"));

describe("parseAppStoreFeed", () => {
  it("maps entries and merges title with body", () => {
    const reviews = parseAppStoreFeed(feed);
    expect(reviews).toHaveLength(3);
    expect(reviews[0]).toMatchObject({
      source: "app_store",
      sourceReviewId: "1000",
      text: "Hidden charges. DP charges were deducted when I sold shares.",
    });
    expect(reviews[0].reviewedAt).toBeInstanceOf(Date);
    expect(reviews[0].rating).toBeGreaterThanOrEqual(1);
  });

  it("skips metadata entries and tolerates empty feeds", () => {
    expect(parseAppStoreFeed({ feed: { entry: [{ id: { label: "app" } }] } })).toEqual([]);
    expect(parseAppStoreFeed({ feed: {} })).toEqual([]);
    expect(parseAppStoreFeed(null)).toEqual([]);
  });
});

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
}

const appEntry = (id: string, date: string) => ({
  id: { label: id },
  updated: { label: date },
  "im:rating": { label: "3" },
  title: { label: "t" },
  content: { label: "body text" },
});

describe("fetchAppStoreReviews", () => {
  it("pages until it passes the cutoff and filters older reviews", async () => {
    const pages = [
      { feed: { entry: [appEntry("1", "2026-11-20T00:00:00Z"), appEntry("2", "2026-11-10T00:00:00Z")] } },
      { feed: { entry: [appEntry("3", "2026-11-05T00:00:00Z"), appEntry("4", "2026-10-01T00:00:00Z")] } },
      { feed: { entry: [appEntry("5", "2026-09-01T00:00:00Z")] } },
    ];
    let calls = 0;
    const fetchImpl = (async () => jsonResponse(pages[calls++])) as unknown as typeof fetch;
    const { reviews, warnings } = await fetchAppStoreReviews({
      appId: 1,
      country: "in",
      since: new Date("2026-11-01T00:00:00Z"),
      fetchImpl,
    });
    expect(reviews.map((r) => r.sourceReviewId)).toEqual(["1", "2", "3"]);
    expect(calls).toBe(2);
    expect(warnings).toEqual([]);
  });

  it("records a warning and keeps earlier pages when a page fails", async () => {
    let calls = 0;
    const fetchImpl = (async () => {
      calls++;
      if (calls === 1) return jsonResponse({ feed: { entry: [appEntry("1", "2026-11-20T00:00:00Z")] } });
      return new Response("nope", { status: 503 });
    }) as unknown as typeof fetch;
    const { reviews, warnings } = await fetchAppStoreReviews({
      appId: 1,
      country: "in",
      since: new Date("2026-01-01T00:00:00Z"),
      fetchImpl,
    });
    expect(reviews).toHaveLength(1);
    expect(warnings[0]).toMatch(/page 2: HTTP 503/);
  });
});

const playItem = (id: string, date: string): IReviewsItem =>
  ({
    id,
    userName: "Real Person",
    userImage: "https://example.com/a.png",
    url: "https://play.google.com/store/apps/details?id=x&reviewId=" + id,
    date,
    score: 1,
    scoreText: "1",
    title: "",
    text: "charges",
    replyDate: "",
    replyText: "",
    version: "5.1.0",
    thumbsUp: 0,
    criterias: [],
  }) as IReviewsItem;

describe("mapPlayReview", () => {
  it("drops reviewer identity fields", () => {
    const mapped = mapPlayReview(playItem("gp1", "2026-11-20T00:00:00Z"));
    expect(mapped).toEqual({
      source: "play_store",
      sourceReviewId: "gp1",
      reviewedAt: new Date("2026-11-20T00:00:00Z"),
      rating: 1,
      text: "charges",
      appVersion: "5.1.0",
    });
    expect(JSON.stringify(mapped)).not.toContain("Real Person");
  });
});

describe("fetchPlayStoreReviews", () => {
  it("follows pagination tokens until the cutoff", async () => {
    const pages = [
      { data: [playItem("a", "2026-11-20T00:00:00Z")], nextPaginationToken: "t1" },
      { data: [playItem("b", "2026-11-05T00:00:00Z"), playItem("c", "2026-10-01T00:00:00Z")], nextPaginationToken: "t2" },
    ];
    const seenTokens: (string | undefined)[] = [];
    const reviewsImpl = (async (o: { nextPaginationToken?: string }) => {
      seenTokens.push(o.nextPaginationToken);
      return pages[seenTokens.length - 1];
    }) as never;
    const { reviews, warnings } = await fetchPlayStoreReviews({
      appId: "x",
      country: "in",
      lang: "en",
      since: new Date("2026-11-01T00:00:00Z"),
      maxPages: 10,
      reviewsImpl,
    });
    expect(reviews.map((r) => r.sourceReviewId)).toEqual(["a", "b"]);
    expect(seenTokens).toEqual([undefined, "t1"]);
    expect(warnings).toEqual([]);
  });

  it("warns when the page limit is hit before the cutoff", async () => {
    const reviewsImpl = (async () => ({
      data: [playItem(String(Math.random()), "2026-11-20T00:00:00Z")],
      nextPaginationToken: "more",
    })) as never;
    const { warnings } = await fetchPlayStoreReviews({
      appId: "x",
      country: "in",
      lang: "en",
      since: new Date("2026-01-01T00:00:00Z"),
      maxPages: 2,
      reviewsImpl,
    });
    expect(warnings[0]).toMatch(/2-page limit/);
  });
});
