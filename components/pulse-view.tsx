import { CheckCircle2, Eye, MessageSquareQuote, Star } from "lucide-react";
import { Pill, SectionLabel, ShareBar, type PillTone } from "@/components/kit";
import { SOURCE_LABEL } from "@/lib/format";
import { countWords } from "@/lib/render/markdown";
import type { Insights, PulseDraft } from "@/lib/schemas";
import type { QuoteDetail } from "@/lib/queries/dashboard";

const barTones: PillTone[] = ["red", "amber", "indigo"];

function Stars({ rating }: { rating?: number }) {
  if (!rating) return null;
  return (
    <span className="flex items-center gap-0.5" aria-label={`${rating} out of 5 stars`}>
      {Array.from({ length: 5 }, (_, i) => (
        <Star key={i} aria-hidden className={i < rating ? "size-3.5 fill-gate text-gate" : "size-3.5 text-slate-300"} />
      ))}
    </span>
  );
}

/** The weekly pulse as structured sections (same content as the Markdown the MCP tool receives). */
export function PulseView({ insights, draft, markdown, quotes }: { insights: Insights; draft: PulseDraft; markdown: string; quotes: QuoteDetail[] }) {
  const themes = insights.top_themes.map((id) => insights.themes.find((t) => t.id === id)).filter(Boolean) as Insights["themes"];
  const words = countWords(markdown);
  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <SectionLabel tone="indigo">1. Top themes identified</SectionLabel>
          <span className="font-mono text-[11px] text-slate-500">
            {insights.sampled ? `${insights.sample_size.toLocaleString("en-IN")} sampled` : `${insights.review_count.toLocaleString("en-IN")} reviews`}
          </span>
        </div>
        <ol className="space-y-2">
          {themes.map((t, i) => {
            const summary = draft.theme_summaries.find((s) => s.theme_id === t.id)?.summary;
            return (
              <li key={t.id} className="rounded-xl border border-line bg-white p-3">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-sm font-medium text-ink">
                    {i + 1}. {t.label}
                  </p>
                  <span className="shrink-0 font-mono text-xs font-medium text-slate-700">{t.sharePct}% share</span>
                </div>
                {summary && <p className="mt-1 text-xs leading-relaxed text-slate-600">{summary}</p>}
                <div className="mt-2">
                  <ShareBar pct={t.sharePct * 3} tone={barTones[i] ?? "slate"} />
                </div>
                <p className="mt-1.5 font-mono text-[10px] text-slate-500">
                  avg {t.avgRating}★ · {t.negSharePct}% negative
                </p>
              </li>
            );
          })}
        </ol>
      </section>

      <section className="space-y-3">
        <SectionLabel tone="emerald">2. What users are saying (verbatim)</SectionLabel>
        <ul className="space-y-2">
          {quotes.map((q) => (
            <li key={q.review_id} className="rounded-xl border border-line bg-white p-3">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  {q.source && (
                    <Pill tone="indigo" mono>
                      {SOURCE_LABEL[q.source]}
                    </Pill>
                  )}
                  <span className="font-mono text-[11px] text-slate-500">{q.review_id}</span>
                </span>
                <Stars rating={q.rating} />
              </div>
              <p className="text-sm italic leading-relaxed text-slate-700">&ldquo;{q.text}&rdquo;</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-xl bg-indigo-50/70 p-4 ring-1 ring-indigo-100">
        <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.06em] text-indigo-800">
          <Eye className="size-4" aria-hidden /> 3. Key observation
        </h3>
        <p className="mt-2 text-[15px] leading-relaxed text-ink">{draft.key_observation}</p>
      </section>

      <section className="space-y-2 rounded-xl border border-line bg-white p-4">
        <SectionLabel tone="emerald">4. Action ideas for product</SectionLabel>
        <ol className="space-y-1.5">
          {draft.action_ideas.map((a, i) => (
            <li key={a} className="flex gap-2 text-sm text-slate-700">
              <span className="font-semibold text-emerald-deep">{i + 1}.</span>
              <span>{a}</span>
            </li>
          ))}
        </ol>
      </section>

      <p className="flex items-center justify-between gap-2 font-mono text-[11px] text-slate-500">
        <span className="flex items-center gap-1">
          <CheckCircle2 className="size-3.5 text-emerald-deep" aria-hidden /> Word count: {words} / 250 max
        </span>
        <span className="flex items-center gap-1">
          <MessageSquareQuote className="size-3.5" aria-hidden /> quotes checked word for word
        </span>
      </p>
    </div>
  );
}
