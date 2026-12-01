import { Filter, Layers, MessagesSquare, Receipt } from "lucide-react";
import type { Insights } from "@/lib/schemas";
import { cn } from "@/lib/utils";

const n = (x: number) => x.toLocaleString("en-IN");

function Stat({ label, value, hint, icon: Icon, accent }: { label: string; value: string; hint: string; icon: typeof Filter; accent: string }) {
  return (
    <div className="relative overflow-hidden rounded-[22px] bg-white p-5 shadow-card ring-1 ring-black/[0.04]">
      <span aria-hidden className={cn("absolute inset-x-0 top-0 h-1", accent)} />
      <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.06em] text-slate-500">
        <Icon className="size-4" aria-hidden />
        {label}
      </p>
      <p className="mt-2 font-heading text-3xl font-bold tracking-tight text-ink">{value}</p>
      <p className="mt-1 text-xs text-slate-500">{hint}</p>
    </div>
  );
}

/**
 * The numbers behind a run's analysis: how many reviews were analyzed, how many were excluded
 * and why, how many themes were found, and how much evidence backs the fee issue.
 */
export function AnalysisSummary({ insights, className }: { insights: Insights; className?: string }) {
  const themes = insights.themes.filter((t) => t.kind !== "other").length;
  const fee = insights.fee_issue;
  const hasFilter = insights.analyzed_count != null;
  const analyzed = hasFilter ? (insights.sampled ? insights.sample_size : insights.analyzed_count!) : insights.sample_size;
  const excluded = hasFilter ? (insights.excluded_count ?? 0) : insights.review_count - insights.sample_size;

  const breakdown = hasFilter
    ? [
        insights.excluded_short_count != null
          ? `${n(insights.excluded_short_count)} too short (under ${insights.min_words ?? 4} real words, like “good” or “nice app 👍”)`
          : `${n(excluded)} shorter than ${insights.min_words ?? 4} words`,
        ...(insights.excluded_generic_count ? [`${n(insights.excluded_generic_count)} generic praise with nothing specific (like “best app for trading”)`] : []),
      ]
    : [];

  return (
    <section aria-label="Analysis summary" className={cn("space-y-3", className)}>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label="Reviews analyzed"
          value={n(analyzed)}
          hint={`of ${n(insights.review_count)} in the 12-week window${insights.sampled ? " (sample)" : ""}`}
          icon={MessagesSquare}
          accent="bg-emerald-deep"
        />
        <Stat
          label={hasFilter ? "Excluded" : "Not sampled"}
          value={n(excluded)}
          hint={
            hasFilter
              ? `${insights.excluded_avg_rating != null ? `avg ${insights.excluded_avg_rating}★ · ` : ""}still in totals and ratings`
              : "older run: a stratified sample was analyzed"
          }
          icon={Filter}
          accent="bg-slate-300"
        />
        <Stat label="Themes" value={String(themes)} hint="top 3 in the weekly pulse" icon={Layers} accent="bg-agent" />
        <Stat label="Fee evidence" value={n(fee.mention_count)} hint={`mentions of ${fee.fee_name}`} icon={Receipt} accent="bg-gate" />
      </div>
      {breakdown.length > 0 && (
        <p className="text-sm leading-relaxed text-slate-600">
          Most reviews are too short or too general to support a theme or a fee claim, so they are counted but not analyzed.{" "}
          <span className="text-ink">Excluded: {breakdown.join("; ")}.</span>
        </p>
      )}
    </section>
  );
}
