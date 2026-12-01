import type { Insights } from "@/lib/schemas";
import { cn } from "@/lib/utils";

/** Colours by what a theme is: problems are warm, requests blue, praise green. */
const PROBLEM_COLORS = ["#E11D48", "#F97316", "#D946EF", "#B45309"];
const REQUEST_COLORS = ["#0EA5E9", "#6366F1"];
const PRAISE_COLORS = ["#00B386", "#65A30D"];
export const THEME_COLORS = PROBLEM_COLORS;
const OTHER = "#94A3B8";
const GENERIC = "#CBD5E1";
const SHORT = "#E2E8F0";

const n = (x: number) => Math.round(x).toLocaleString("en-IN");
const ins_themeCount = (ins: Insights) => ins.themes.filter((t) => t.kind !== "other").length;
const TARGET_DOTS = 1000;

export interface SieveGroup {
  key: string;
  label: string;
  count: number;
  color: string;
  note?: string;
}

/**
 * Where every review in the window ended up: each theme, then the reviews left out (too short,
 * generic praise). Theme counts from a sampled run are scaled up to the analyzed total.
 */
export function sieveGroups(ins: Insights): {
  themed: SieveGroup[];
  leftOut: SieveGroup[];
  analyzed: number;
} {
  const hasFilter = ins.analyzed_count != null;
  const analyzed = hasFilter ? ins.analyzed_count! : ins.sample_size;
  const classified = ins.themes.reduce((t, th) => t + th.count, 0) || 1;
  const scale = analyzed / classified;
  const ranked = [...ins.themes].filter((t) => t.kind !== "other").sort((a, b) => b.count - a.count);
  const used = { problem: 0, request: 0, praise: 0 };
  const colorFor = (kind: "problem" | "request" | "praise") => {
    const palette = kind === "problem" ? PROBLEM_COLORS : kind === "request" ? REQUEST_COLORS : PRAISE_COLORS;
    return palette[used[kind]++ % palette.length];
  };
  const themed: SieveGroup[] = ranked.map((t) => ({
    key: t.id,
    label: t.label,
    count: t.count * scale,
    color: colorFor(t.kind === "other" ? "problem" : t.kind),
    note: `${t.sharePct}%`,
  }));
  const other = ins.themes.find((t) => t.kind === "other");
  if (other && other.count > 0)
    themed.push({
      key: other.id,
      label: "Other",
      count: other.count * scale,
      color: OTHER,
      note: `${other.sharePct}%`,
    });
  const leftOut: SieveGroup[] = hasFilter
    ? [
        {
          key: "short",
          label: "Too short",
          count: ins.excluded_short_count ?? ins.excluded_count ?? 0,
          color: SHORT,
          note: `under ${ins.min_words ?? 4} real words`,
        },
        ...(ins.excluded_generic_count
          ? [
              {
                key: "generic",
                label: "Generic praise",
                count: ins.excluded_generic_count,
                color: GENERIC,
                note: "nothing specific",
              },
            ]
          : []),
      ]
    : [
        {
          key: "unsampled",
          label: "Not analyzed",
          count: ins.review_count - ins.sample_size,
          color: SHORT,
          note: "this older run analyzed a sample",
        },
      ];
  return { themed, leftOut, analyzed };
}

/** Splits `total` dots across groups in proportion, so the dots always add up. */
function allocate(groups: SieveGroup[], total: number, unit: number): number[] {
  const raw = groups.map((g) => g.count / unit);
  const dots = raw.map((r) => Math.floor(r));
  let missing = total - dots.reduce((t, d) => t + d, 0);
  const order = raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0]);
  for (let k = 0; missing > 0 && k < order.length; k++, missing--) dots[order[k][1]]++;
  return dots;
}

/**
 * The review sieve: one dot for every ~10 reviews in the window, coloured by what happened to it.
 * The dots fill in once on load (skipped for reduced motion).
 */
export function ReviewSieve({
  insights,
  className,
  compact,
}: {
  insights: Insights;
  className?: string;
  compact?: boolean;
}) {
  const { themed, leftOut, analyzed } = sieveGroups(insights);
  const all = [...themed, ...leftOut];
  const total = insights.review_count;
  const unit = Math.max(1, Math.ceil(total / TARGET_DOTS));
  const counts = allocate(all, Math.round(total / unit), unit);
  const dots = all.flatMap((g, gi) => Array.from({ length: counts[gi] }, () => g.color));

  const excluded = leftOut.reduce((t, g) => t + g.count, 0);
  const themeCount = ins_themeCount(insights);
  const stats = [
    {
      label: "Reviews analyzed",
      value: n(analyzed),
      note: `of ${n(total)} in the window${insights.sampled ? " (sample)" : ""}`,
      color: "#00B386",
    },
    {
      label: "Excluded",
      value: n(excluded),
      note: leftOut.map((g) => `${n(g.count)} ${g.label.toLowerCase()}`).join(", "),
      color: "#94A3B8",
    },
    { label: "Themes", value: String(themeCount), note: "top 3 in the weekly pulse", color: "#6366F1" },
    {
      label: "Fee evidence",
      value: n(insights.fee_issue.mention_count),
      note: `mentions of ${insights.fee_issue.fee_name}`,
      color: "#F59E0B",
    },
  ];

  return (
    <div className={cn("space-y-8", className)}>
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-[22px] bg-line shadow-card ring-1 ring-black/[0.04] lg:grid-cols-4">
        {stats.map((st) => (
          <div key={st.label} className="bg-white p-5 sm:p-6">
            <dt className="flex items-center gap-2 text-sm font-medium text-slate-600">
              <span aria-hidden className="size-2.5 rounded-full" style={{ background: st.color }} />
              {st.label}
            </dt>
            <dd className="mt-2 font-heading text-[2.4rem] font-extrabold leading-none tracking-tight tabular-nums text-ink">
              {st.value}
            </dd>
            <dd className="mt-2 text-xs leading-snug text-slate-500">{st.note}</dd>
          </div>
        ))}
      </dl>
      <section aria-label="Where the reviews went" className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div>
          <p className={cn("max-w-2xl text-pretty text-ink", compact ? "text-base" : "text-lg")}>
            <span className="font-heading font-bold">{n(total)} reviews</span> came in over{" "}
            {insights.window.weeks} weeks.{" "}
            {insights.analyzed_count != null ? (
              <>
                <span className="font-heading font-bold">{n(analyzed)}</span> had something specific to say
                {insights.sampled ? (
                  <>
                    , and the agents read a sample of{" "}
                    <span className="font-heading font-bold">{n(insights.sample_size)}</span>.
                  </>
                ) : (
                  ", and the agents read every one of them."
                )}
              </>
            ) : (
              <>
                The agents read a sample of{" "}
                <span className="font-heading font-bold">{n(insights.sample_size)}</span>.
              </>
            )}
          </p>
          <div
            role="img"
            aria-label={`${n(total)} reviews: ${all.map((g) => `${n(g.count)} ${g.label}`).join(", ")}`}
            className="sieve mt-5 grid grid-cols-[repeat(40,minmax(0,1fr))] gap-[3px] sm:grid-cols-[repeat(50,minmax(0,1fr))]"
          >
            {dots.map((c, i) => (
              <span
                key={i}
                className="sieve-dot aspect-square rounded-full"
                style={{ background: c, animationDelay: `${Math.min(i, 999) * 1.1}ms` }}
              />
            ))}
          </div>
          <p className="mt-3 text-xs text-slate-500">Each dot is about {unit} reviews.</p>
        </div>

        <div className="space-y-6 text-sm">
          <div>
            <h3 className="font-heading text-base font-bold text-ink">Read and themed</h3>
            <ul className="mt-2 space-y-1.5">
              {themed.map((g) => (
                <li key={g.key} className="flex items-baseline gap-2.5">
                  <span
                    aria-hidden
                    className="size-2.5 shrink-0 translate-y-[-1px] rounded-full"
                    style={{ background: g.color }}
                  />
                  <span className="min-w-0 flex-1 text-slate-700">{g.label}</span>
                  <span className="font-heading font-semibold tabular-nums text-ink">{n(g.count)}</span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="font-heading text-base font-bold text-ink">Left out</h3>
            <ul className="mt-2 space-y-1.5">
              {leftOut.map((g) => (
                <li key={g.key} className="flex items-baseline gap-2.5">
                  <span
                    aria-hidden
                    className="size-2.5 shrink-0 translate-y-[-1px] rounded-full ring-1 ring-slate-300"
                    style={{ background: g.color }}
                  />
                  <span className="min-w-0 flex-1 text-slate-700">
                    {g.label} <span className="text-slate-400">({g.note})</span>
                  </span>
                  <span className="font-heading font-semibold tabular-nums text-ink">{n(g.count)}</span>
                </li>
              ))}
            </ul>
            {insights.excluded_avg_rating != null && (
              <p className="mt-2 text-xs text-slate-500">
                They average {insights.excluded_avg_rating}★ and still count toward totals and ratings.
              </p>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
