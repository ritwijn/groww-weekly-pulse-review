/**
 * Guardrails from PRD §10. Pure functions: the QA Critic's run_checks tool and the
 * final approval gate both call these, so the rules can't drift apart.
 */
import { appConfig } from "@/config/app";
import { containsPii } from "@/lib/collect/pii";
import { countWords } from "@/lib/render/markdown";
import type { FeeExplainer, Insights, Quote, Violation } from "@/lib/schemas";

const { analysis, outputs, officialDomains, toneBlocklist } = appConfig;

export const normalizeWs = (s: string) => s.replace(/\s+/g, " ").trim();

/** A quote must be a contiguous, word-for-word span of its review (whitespace-insensitive). */
export function isVerbatim(quote: string, reviewText: string): boolean {
  const q = normalizeWs(quote).replace(/^["“]|["”]$/g, "");
  return q.length > 0 && normalizeWs(reviewText).includes(q);
}

export function hostAllowed(url: string, domains: readonly string[] = officialDomains): boolean {
  try {
    const { hostname, protocol } = new URL(url);
    if (protocol !== "https:") return false;
    return domains.some((d) => hostname === d || hostname.endsWith(`.${d}`));
  } catch {
    return false;
  }
}

export function checkThemes(insights: Insights): Violation[] {
  const v: Violation[] = [];
  const named = insights.themes.filter((t) => t.id !== "T0");
  if (named.length < 1 || named.length > analysis.maxThemes) {
    v.push({ check: "theme_count", target: "themes", message: `Expected 1–${analysis.maxThemes} themes, got ${named.length}` });
  }
  if (insights.top_themes.length !== analysis.topThemes) {
    v.push({ check: "top_themes", target: "themes", message: `Expected ${analysis.topThemes} top themes` });
  }
  for (const id of insights.top_themes) {
    if (!named.some((t) => t.id === id)) v.push({ check: "top_themes", target: "themes", message: `Top theme ${id} is not defined` });
  }
  return v;
}

export function checkQuotes(quotes: Quote[], reviewText: (id: string) => string | undefined, topThemes: string[]): Violation[] {
  const v: Violation[] = [];
  if (quotes.length !== analysis.quoteCount) {
    v.push({ check: "quote_count", target: "quotes", message: `Expected ${analysis.quoteCount} quotes, got ${quotes.length}` });
  }
  for (const q of quotes) {
    const text = reviewText(q.review_id);
    if (text === undefined) v.push({ check: "quote_source", target: "quotes", message: `${q.review_id} is not a review in this run` });
    else if (!isVerbatim(q.text, text)) v.push({ check: "quote_verbatim", target: "quotes", message: `Quote from ${q.review_id} is not word-for-word` });
    if (countWords(q.text) > analysis.maxQuoteWords) {
      v.push({ check: "quote_length", target: "quotes", message: `Quote from ${q.review_id} is over ${analysis.maxQuoteWords} words` });
    }
    if (!topThemes.includes(q.theme_id)) v.push({ check: "quote_theme", target: "quotes", message: `Quote ${q.review_id} is not from a top theme` });
  }
  return v;
}

export function checkFeeLinkage(insights: Insights, explainer?: FeeExplainer): Violation[] {
  const v: Violation[] = [];
  if (insights.fee_issue.mention_count < analysis.minFeeMentions) {
    v.push({
      check: "fee_evidence",
      target: "fee",
      message: `Only ${insights.fee_issue.mention_count} reviews mention ${insights.fee_issue.fee_name} (need ${analysis.minFeeMentions})`,
    });
  }
  if (explainer && explainer.fee_name !== insights.fee_issue.fee_name) {
    v.push({ check: "fee_linkage", target: "explainer", message: "Explainer is about a different fee than the one detected" });
  }
  return v;
}

/** Every number written in the pulse must appear in the insights (no invented figures) [WP-4]. */
export function inventedNumbers(markdown: string, insights: Insights): string[] {
  const allowed = new Set<string>();
  const add = (n: number | string) => allowed.add(String(n));
  for (const t of insights.themes) [t.count, t.sharePct, t.avgRating, t.negSharePct, t.recentSharePct].forEach(add);
  [insights.review_count, insights.sample_size, insights.fee_issue.mention_count, insights.window.weeks].forEach(add);
  [insights.analyzed_count, insights.excluded_count, insights.excluded_short_count, insights.excluded_generic_count, insights.excluded_avg_rating, insights.min_words].forEach(
    (n) => n != null && add(n),
  );
  for (let i = 1; i <= 5; i++) add(i); // list numbering, "3 themes", ratings
  const text = markdown.replace(/^#.*$/m, ""); // header holds the date
  const quotes = insights.quotes.map((q) => q.text).join(" ");
  const found = text.match(/\d+(?:\.\d+)?/g) ?? [];
  return [...new Set(found)].filter((n) => !allowed.has(n) && !quotes.includes(n));
}

export function checkPulse(markdown: string, insights: Insights, draft: { action_ideas: string[] }): Violation[] {
  const v: Violation[] = [];
  const words = countWords(markdown);
  if (words > outputs.pulseMaxWords) {
    v.push({ check: "pulse_length", target: "pulse", message: `Pulse is ${words} words (max ${outputs.pulseMaxWords})` });
  }
  for (const section of ["**Top Themes**", "**What Users Are Saying**", "**Key Observation**", "**Action Ideas**"]) {
    if (!markdown.includes(section)) v.push({ check: "pulse_sections", target: "pulse", message: `Missing section ${section}` });
  }
  if (draft.action_ideas.length !== 3) v.push({ check: "pulse_actions", target: "pulse", message: "Need exactly 3 action ideas" });
  const invented = inventedNumbers(markdown, insights);
  if (invented.length) {
    v.push({ check: "pulse_numbers", target: "pulse", message: `Numbers not found in the insights: ${invented.join(", ")}` });
  }
  return v;
}

export function checkExplainer(explainer: FeeExplainer, markdown: string): Violation[] {
  const v: Violation[] = [];
  if (explainer.bullets.length < 1 || explainer.bullets.length > outputs.explainerMaxBullets) {
    v.push({ check: "explainer_bullets", target: "explainer", message: `Use 1–${outputs.explainerMaxBullets} bullets` });
  }
  if (explainer.source_urls.length !== outputs.explainerSourceCount) {
    v.push({ check: "explainer_sources", target: "explainer", message: `Need exactly ${outputs.explainerSourceCount} source links` });
  }
  for (const url of explainer.source_urls) {
    if (!hostAllowed(url)) v.push({ check: "explainer_domain", target: "explainer", message: `${url} is not an allow-listed official domain` });
  }
  if (new Set(explainer.source_urls).size !== explainer.source_urls.length) {
    v.push({ check: "explainer_sources", target: "explainer", message: "The two sources must be different" });
  }
  if (!/Last checked: \d{4}-\d{2}-\d{2}/.test(markdown)) {
    v.push({ check: "explainer_last_checked", target: "explainer", message: "Missing 'Last checked: YYYY-MM-DD'" });
  }
  return v;
}

export function checkTone(text: string, target: "pulse" | "explainer"): Violation[] {
  const lower = text.toLowerCase();
  return toneBlocklist
    .filter((phrase) => new RegExp(`\\b${phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(lower))
    .map((phrase) => ({ check: "tone", target, message: `Avoid promotional, apologetic or advisory wording: "${phrase}"` }));
}

export function checkPii(text: string, target: "pulse" | "explainer"): Violation[] {
  return containsPii(text.replaceAll("[REDACTED]", ""))
    ? [{ check: "pii", target, message: "Output contains something that looks like personal data" }]
    : [];
}

export interface CheckInput {
  insights: Insights;
  pulseMarkdown: string;
  pulseDraft: { action_ideas: string[] };
  explainer: FeeExplainer;
  explainerMarkdown: string;
  reviewText: (id: string) => string | undefined;
}

export function runAllChecks(i: CheckInput): Violation[] {
  return [
    ...checkThemes(i.insights),
    ...checkQuotes(i.insights.quotes, i.reviewText, i.insights.top_themes),
    ...checkFeeLinkage(i.insights, i.explainer),
    ...checkPulse(i.pulseMarkdown, i.insights, i.pulseDraft),
    ...checkExplainer(i.explainer, i.explainerMarkdown),
    ...checkTone(i.pulseMarkdown, "pulse"),
    ...checkTone(i.explainerMarkdown, "explainer"),
    ...checkPii(i.pulseMarkdown, "pulse"),
    ...checkPii(i.explainerMarkdown, "explainer"),
  ];
}
