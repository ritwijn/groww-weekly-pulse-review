import type { FeeExplainer, Insights, PulseDraft } from "@/lib/schemas";

/** Week label used in headers, subjects and the Pulse Log: the run date in IST (YYYY-MM-DD). */
export function weekOf(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(date);
}

/** Renders the weekly pulse from the PRD template [WP-2, WP-3]. Quotes and shares come from code. */
export function renderPulse(insights: Insights, draft: PulseDraft): string {
  const themeById = new Map(insights.themes.map((t) => [t.id, t]));
  const summaries = insights.top_themes.map((id, i) => {
    const theme = themeById.get(id);
    const summary = draft.theme_summaries.find((s) => s.theme_id === id)?.summary ?? "";
    const share = theme ? `${theme.sharePct}%` : "";
    return `${i + 1}. ${theme?.label ?? id}: ${summary} (${share})`;
  });
  return [
    `# Groww Weekly Product Pulse, Week of ${insights.run_date}`,
    "",
    "**Top Themes**",
    ...summaries,
    "",
    "**What Users Are Saying**",
    ...insights.quotes.map((q) => `- "${q.text}"`),
    "",
    "**Key Observation**",
    draft.key_observation,
    "",
    "**Action Ideas**",
    ...draft.action_ideas.map((a, i) => `${i + 1}. ${a}`),
  ].join("\n");
}

/** Renders the fee explainer from the PRD template [FE-1..5]. */
export function renderExplainer(explainer: FeeExplainer): string {
  return [
    `### Understanding ${explainer.fee_name}`,
    `_Addresses: ${explainer.addresses}_`,
    "",
    ...explainer.bullets.map((b) => `- ${b}`),
    "",
    "**Sources:**",
    ...explainer.source_urls.map((u, i) => `${i + 1}. ${u}`),
    "",
    `Last checked: ${explainer.last_checked}`,
  ].join("\n");
}

/** Counts words the way a reader would: Markdown symbols and list markers don't count. */
export function countWords(markdown: string): number {
  const text = markdown
    .replace(/[#*_`>-]/g, " ")
    .replace(/^\s*\d+\.\s/gm, " ")
    .replace(/\(\d+(\.\d+)?%\)/g, " ");
  return text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}
