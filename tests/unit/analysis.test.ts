import { describe, expect, it } from "vitest";
import { computeThemeStats, needsRefinement, stratifiedSample } from "@/lib/analysis/stats";
import { countWords, renderExplainer, renderPulse } from "@/lib/render/markdown";
import type { Insights } from "@/lib/schemas";
import {
  checkExplainer,
  checkPulse,
  checkQuotes,
  checkTone,
  hostAllowed,
  inventedNumbers,
  isVerbatim,
  runAllChecks,
} from "@/lib/validate/checks";

const now = new Date("2026-11-30T00:00:00Z");
const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);

describe("stratifiedSample", () => {
  const items = Array.from({ length: 1000 }, (_, i) => ({
    id: `id-${i}`,
    reviewedAt: daysAgo(i % 84),
    rating: (i % 5) + 1,
  }));

  it("returns everything when under the cap", () => {
    expect(stratifiedSample(items.slice(0, 10), 50, "s")).toHaveLength(10);
  });

  it("returns exactly max items, deterministically", () => {
    const a = stratifiedSample(items, 300, "run-1");
    const b = stratifiedSample(items, 300, "run-1");
    expect(a).toHaveLength(300);
    expect(a.map((x) => x.id)).toEqual(b.map((x) => x.id));
    expect(stratifiedSample(items, 300, "run-2").map((x) => x.id)).not.toEqual(a.map((x) => x.id));
  });

  it("keeps the rating mix roughly proportional", () => {
    const sample = stratifiedSample(items, 300, "run-1");
    for (let r = 1; r <= 5; r++) {
      const n = sample.filter((x) => x.rating === r).length;
      expect(n).toBeGreaterThan(50);
      expect(n).toBeLessThan(70);
    }
  });
});

const draft = {
  themes: [
    { id: "T1", label: "DP charges", description: "Users surprised by DP charges", inclusion_rule: "mentions DP or depository charges", kind: "problem" as const },
    { id: "T2", label: "App crashes", description: "App crashes or freezes", inclusion_rule: "mentions crash, freeze, hang", kind: "problem" as const },
    { id: "T3", label: "Good experience", description: "Positive feedback", inclusion_rule: "praise without a problem", kind: "praise" as const },
    { id: "T4", label: "KYC delays", description: "Onboarding stuck", inclusion_rule: "mentions KYC", kind: "problem" as const },
  ],
};

describe("computeThemeStats", () => {
  const assigned = [
    ...Array(30).fill({ themeId: "T1", rating: 1, reviewedAt: daysAgo(3) }),
    ...Array(30).fill({ themeId: "T3", rating: 5, reviewedAt: daysAgo(40) }),
    ...Array(20).fill({ themeId: "T2", rating: 2, reviewedAt: daysAgo(10) }),
    ...Array(10).fill({ themeId: "T4", rating: 3, reviewedAt: daysAgo(70) }),
    ...Array(10).fill({ themeId: "T0", rating: 4, reviewedAt: daysAgo(5) }),
  ];
  const { themes, topThemes } = computeThemeStats(draft, assigned, now, 3);

  it("computes shares, ratings and negative share in code", () => {
    const t1 = themes.find((t) => t.id === "T1")!;
    expect(t1).toMatchObject({ count: 30, sharePct: 30, avgRating: 1, negSharePct: 100, recentSharePct: 100 });
    expect(themes.find((t) => t.id === "T0")?.sharePct).toBe(10);
  });

  it("ranks problem themes first; praise never takes a top slot while problems remain", () => {
    expect(topThemes).toEqual(["T1", "T2", "T4"]);
    expect(topThemes).not.toContain("T3");
    expect(topThemes).not.toContain("T0");
  });

  it("treats an overwhelmingly positive theme as praise even if labeled a problem", () => {
    const mislabeled = { themes: draft.themes.map((t) => (t.id === "T3" ? { ...t, kind: "problem" as const } : t)) };
    const result = computeThemeStats(mislabeled, assigned, now, 3);
    expect(result.themes.find((t) => t.id === "T3")?.kind).toBe("praise");
    expect(result.topThemes).not.toContain("T3");
  });

  it("lets praise fill a slot only when there aren't enough problem themes", () => {
    const fewProblems = { themes: draft.themes.filter((t) => t.id === "T1" || t.id === "T3") };
    const result = computeThemeStats(fewProblems, assigned, now, 3);
    expect(result.topThemes).toEqual(["T1", "T3"]);
  });

  it("flags refinement when Other is too large", () => {
    expect(needsRefinement(themes, 0.15)).toBe(false);
    expect(needsRefinement(themes, 0.05)).toBe(true);
  });
});

const insights: Insights = {
  run_date: "2026-11-30",
  window: { start: "2026-09-07", end: "2026-11-30", weeks: 12 },
  review_count: 10999,
  sample_size: 1500,
  sampled: true,
  themes: [
    { id: "T1", label: "DP charges", description: "", kind: "problem", count: 450, sharePct: 30, avgRating: 1.6, negSharePct: 82, recentSharePct: 40, score: 1, rank: 1 },
    { id: "T2", label: "App crashes", description: "", kind: "problem", count: 300, sharePct: 20, avgRating: 1.9, negSharePct: 75, recentSharePct: 30, score: 0.5, rank: 2 },
    { id: "T3", label: "KYC delays", description: "", kind: "problem", count: 150, sharePct: 10, avgRating: 2.2, negSharePct: 60, recentSharePct: 20, score: 0.2, rank: 3 },
    { id: "T0", label: "Other", description: "", kind: "other", count: 600, sharePct: 40, avgRating: 4, negSharePct: 10, recentSharePct: 30, score: 0, rank: 0 },
  ],
  top_themes: ["T1", "T2", "T3"],
  quotes: [
    { review_id: "R1", theme_id: "T1", text: "DP charges were deducted when I sold" },
    { review_id: "R2", theme_id: "T2", text: "app crashes at market open" },
    { review_id: "R3", theme_id: "T3", text: "KYC stuck for 10 days" },
  ],
  fee_issue: {
    fee_name: "DP charges",
    family: "DP charges",
    confusion_summary: "Users think it is a hidden fee; it is a depository charge per scrip on the day of selling.",
    evidence_review_ids: ["R1", "R4"],
    mention_count: 47,
  },
};

const reviews: Record<string, string> = {
  R1: "Worst. DP charges were deducted when I sold shares, nobody told me",
  R2: "The app crashes at market open every day",
  R3: "My KYC stuck for 10 days, no reply",
};

const pulseDraft = {
  theme_summaries: [
    { theme_id: "T1", summary: "Users are surprised by DP charges on sell orders." },
    { theme_id: "T2", summary: "Crashes cluster around market open." },
    { theme_id: "T3", summary: "KYC verification takes too long." },
  ],
  key_observation: "Charge-related confusion is the largest and most negative theme, ahead of stability issues.",
  action_ideas: [
    "Show DP charges in the sell order preview before confirmation.",
    "Investigate crash reports from market-open sessions.",
    "Send KYC status updates by SMS.",
  ],
};

const explainer = {
  fee_name: "DP charges",
  addresses: insights.fee_issue.confusion_summary,
  bullets: ["DP charges are levied by the depository when shares leave your demat account.", "They apply once per scrip per day of selling."],
  source_urls: ["https://groww.in/pricing", "https://www.cdslindia.com/Footer/tariff.html"],
  last_checked: "2026-11-30",
};

describe("renderers", () => {
  it("renders the pulse in the template order with shares from code", () => {
    const md = renderPulse(insights, pulseDraft);
    expect(md.split("\n")[0]).toBe("# Groww Weekly Product Pulse, Week of 2026-11-30");
    expect(md).toContain("1. DP charges: Users are surprised by DP charges on sell orders. (30%)");
    expect(md.indexOf("**Top Themes**")).toBeLessThan(md.indexOf("**Action Ideas**"));
    expect(countWords(md)).toBeLessThan(250);
  });

  it("renders the explainer with sources and last checked", () => {
    const md = renderExplainer(explainer);
    expect(md).toContain("### Understanding DP charges");
    expect(md).toContain("Last checked: 2026-11-30");
  });
});

describe("checks", () => {
  it("accepts verbatim quotes and rejects paraphrases", () => {
    expect(isVerbatim("DP charges were  deducted", reviews.R1)).toBe(true);
    expect(isVerbatim('"DP charges were deducted"', reviews.R1)).toBe(true);
    expect(isVerbatim("DP fees were deducted", reviews.R1)).toBe(false);
    expect(checkQuotes(insights.quotes, (id) => reviews[id], insights.top_themes)).toEqual([]);
    const bad = checkQuotes([{ review_id: "R9", theme_id: "T4", text: "x y z" }], (id) => reviews[id], insights.top_themes);
    expect(bad.map((v) => v.check)).toEqual(expect.arrayContaining(["quote_count", "quote_source", "quote_theme"]));
  });

  it("allows only https official domains", () => {
    expect(hostAllowed("https://groww.in/pricing")).toBe(true);
    expect(hostAllowed("https://www.sebi.gov.in/x")).toBe(true);
    expect(hostAllowed("http://groww.in/pricing")).toBe(false);
    expect(hostAllowed("https://groww.in.evil.com/")).toBe(false);
    expect(hostAllowed("not a url")).toBe(false);
  });

  it("flags numbers that aren't in the insights", () => {
    expect(inventedNumbers("Charges rose 30% and 82% of it is negative", insights)).toEqual([]);
    expect(inventedNumbers("Complaints doubled to 64%", insights)).toEqual(["64"]);
  });

  it("enforces pulse length and sections", () => {
    const long = renderPulse(insights, { ...pulseDraft, key_observation: "word ".repeat(260) });
    expect(checkPulse(long, insights, pulseDraft).map((v) => v.check)).toContain("pulse_length");
    expect(checkPulse("# x", insights, pulseDraft).map((v) => v.check)).toContain("pulse_sections");
  });

  it("enforces explainer bullets, sources and last checked", () => {
    const bad = { ...explainer, bullets: Array(7).fill("A fact about fees."), source_urls: ["https://example.com/a", "https://example.com/a"] };
    const checks = checkExplainer(bad, "no date").map((v) => v.check);
    expect(checks).toEqual(expect.arrayContaining(["explainer_bullets", "explainer_domain", "explainer_sources", "explainer_last_checked"]));
  });

  it("flags promotional or advisory tone", () => {
    expect(checkTone("Groww is the best app, you should invest now", "explainer")).toHaveLength(2);
    expect(checkTone("DP charges apply per scrip.", "explainer")).toEqual([]);
  });

  it("passes a clean, complete set of outputs", () => {
    const pulseMarkdown = renderPulse(insights, pulseDraft);
    const explainerMarkdown = renderExplainer(explainer);
    expect(
      runAllChecks({ insights, pulseMarkdown, pulseDraft, explainer, explainerMarkdown, reviewText: (id) => reviews[id] }),
    ).toEqual([]);
  });
});
