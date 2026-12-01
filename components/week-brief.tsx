import { Check } from "lucide-react";
import { CopyButton, DownloadButton } from "@/components/copy-button";
import { ExplainerView } from "@/components/explainer-view";
import { ReviewSieve, sieveGroups } from "@/components/review-sieve";
import type { QuoteDetail } from "@/lib/queries/dashboard";
import type { FeeExplainer, Insights, PulseDraft } from "@/lib/schemas";

/**
 * The week's results as one editorial page: the key observation as the headline, where every
 * review went (the sieve), the top themes with their quotes, what to do next, and the fee explainer.
 * Used on the admin home and at the end of a Run now playback.
 */
export function WeekBrief({
  insights: ins,
  pulse,
  explainer,
  quotes,
  headingLevel = "h1",
}: {
  insights: Insights;
  pulse: { draft: PulseDraft; markdown: string };
  explainer: { explainer: FeeExplainer; markdown: string };
  quotes: QuoteDetail[];
  /** The key observation is the page headline on the admin home, a section heading elsewhere. */
  headingLevel?: "h1" | "h2";
}) {
  const Headline = headingLevel;
  const colorOf = new Map(sieveGroups(ins).themed.map((g) => [g.key, g.color]));
  const themeById = new Map(ins.themes.map((t) => [t.id, t]));
  const summaryById = new Map(pulse.draft.theme_summaries.map((s) => [s.theme_id, s.summary]));
  const quoteByTheme = new Map(quotes.map((q) => [q.theme_id, q]));
  return (
    <div className="space-y-14">
      <Headline className="max-w-4xl text-balance font-heading text-[clamp(1.85rem,3.3vw,2.85rem)] font-bold leading-[1.12] tracking-[-0.02em] text-ink">
        {pulse.draft.key_observation}
      </Headline>

      <ReviewSieve insights={ins} />

      <div className="grid gap-14 lg:grid-cols-[minmax(0,1fr)_25rem]">
        <section aria-label="Top themes">
          <h2 className="font-heading text-2xl font-bold tracking-tight text-ink">Top themes</h2>
          <ol className="mt-7 space-y-9">
            {ins.top_themes.map((id, i) => {
              const t = themeById.get(id);
              if (!t) return null;
              const color = colorOf.get(id) ?? "#0F172A";
              const quote = quoteByTheme.get(id);
              return (
                <li key={id} className="grid grid-cols-[2.75rem_minmax(0,1fr)] gap-x-4">
                  <span
                    className="font-heading text-[2.6rem] font-extrabold leading-none tabular-nums"
                    style={{ color }}
                  >
                    {i + 1}
                  </span>
                  <div className="max-w-[62ch]">
                    <h3 className="font-heading text-lg font-bold text-ink">{t.label}</h3>
                    <p className="mt-1 text-slate-700">{summaryById.get(id) ?? t.description}</p>
                    <p className="mt-2 text-sm text-slate-500">
                      {t.sharePct}% of analyzed reviews, {t.negSharePct}% of them negative, average{" "}
                      {t.avgRating}★
                    </p>
                    {quote && (
                      <blockquote className="mt-4 border-l-[3px] pl-4" style={{ borderColor: color }}>
                        <p className="text-[15px] leading-relaxed text-ink">“{quote.text}”</p>
                        {quote.rating != null && (
                          <footer className="mt-1.5 text-xs text-slate-500">
                            <span
                              aria-label={`${quote.rating} out of 5 stars`}
                              className="tracking-tight text-amber-500"
                            >
                              {"★".repeat(quote.rating)}
                              <span className="text-slate-300">{"★".repeat(5 - quote.rating)}</span>
                            </span>{" "}
                            on the {quote.source === "app_store" ? "App Store" : "Play Store"}
                          </footer>
                        )}
                      </blockquote>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>

          <h2 className="mt-14 font-heading text-2xl font-bold tracking-tight text-ink">What to do next</h2>
          <ul className="mt-5 max-w-[62ch] space-y-3">
            {pulse.draft.action_ideas.map((a) => (
              <li key={a} className="flex gap-3 text-slate-700">
                <Check className="mt-1 size-4 shrink-0 text-emerald-deep" aria-hidden />
                {a}
              </li>
            ))}
          </ul>
          <div className="mt-7 flex flex-wrap gap-2">
            <CopyButton text={pulse.markdown} label="Copy the pulse" done="Pulse copied" />
            <DownloadButton
              text={pulse.markdown}
              filename={`weekly-pulse-${ins.run_date}.md`}
              label="Download"
            />
          </div>
        </section>

        <aside
          aria-label="Fee explainer"
          className="h-fit rounded-[22px] bg-white p-6 shadow-card ring-1 ring-black/[0.04] lg:sticky lg:top-24"
        >
          <h2 className="font-heading text-sm font-semibold text-slate-500">The fee users misread</h2>
          <div className="mt-3">
            <ExplainerView explainer={explainer.explainer} />
          </div>
          <div className="mt-5">
            <CopyButton
              text={explainer.markdown}
              label="Copy for support"
              done="Support snippet copied"
              variant="indigo"
            />
          </div>
        </aside>
      </div>
    </div>
  );
}
