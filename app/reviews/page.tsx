import { Apple, Database, Download, Radar, Search, Smartphone, Star } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { z } from "zod";
import { Panel, PageTitle, Pill, ShareBar, type PillTone } from "@/components/kit";
import { reviewCounts } from "@/lib/ui/review-counts";
import { ReviewSieve } from "@/components/review-sieve";
import { appConfig } from "@/config/app";
import { loadArtifact } from "@/lib/analysis/run-data";
import { db } from "@/lib/db";
import { DATASET_LABEL, formatDate, formatNumber, SOURCE_LABEL } from "@/lib/format";
import { getDashboardRuns } from "@/lib/queries/dashboard";
import { feeFamilyCounts, getReviewSummary, listReviews, ratingCounts, REVIEWS_PAGE_SIZE, type ReviewFilters } from "@/lib/queries/reviews";
import type { Insights } from "@/lib/schemas";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Reviews" };

const FiltersSchema = z.object({
  source: z.enum(["play_store", "app_store"]).optional().catch(undefined),
  dataset: z.enum(["seed", "scraped"]).optional().catch(undefined),
  rating: z.coerce.number().int().min(1).max(5).optional().catch(undefined),
  q: z.string().trim().max(100).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(10_000).default(1).catch(1),
});

type SearchParams = Record<string, string | string[] | undefined>;

function parseFilters(params: SearchParams): ReviewFilters {
  const flat = Object.fromEntries(Object.entries(params).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v || undefined]));
  return FiltersSchema.parse(flat);
}

function pageHref(filters: ReviewFilters, page: number): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...filters, page })) {
    if (value !== undefined && value !== "" && !(key === "page" && value === 1)) params.set(key, String(value));
  }
  const qs = params.toString();
  return qs ? `/reviews?${qs}` : "/reviews";
}

const downloadBtn = "inline-flex items-center gap-2 rounded-full border border-line bg-white px-3.5 py-2 text-sm font-semibold text-ink shadow-card hover:bg-slate-50";

export default function ReviewsPage({ searchParams }: PageProps<"/reviews">) {
  return (
    <>
      <PageTitle
        title="Reviews"
        description="Public Groww reviews from the last 12 weeks."
        actions={
          <>
            <a className={downloadBtn} href="/api/reviews/export?set=window" download>
              <Download className="size-4 text-emerald-deep" aria-hidden /> Download CSV
            </a>
            <a className={downloadBtn} href="/api/reviews/export?set=seed" download>
              <Database className="size-4 text-agent" aria-hidden /> Initial dataset
            </a>
            <a className={downloadBtn} href="/api/reviews/export?set=scraped" download>
              <Download className="size-4 text-slate-500" aria-hidden /> New reviews
            </a>
          </>
        }
      />
      <Suspense fallback={<p className="text-sm text-slate-500">Loading reviews…</p>}>
        <Explorer searchParams={searchParams} />
      </Suspense>
    </>
  );
}

const familyOf = (text: string) =>
  Object.entries(appConfig.feeKeywordFamilies).find(([, phrases]) =>
    phrases.some((p) => new RegExp(`\\b${p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(text)),
  )?.[0];

function Highlight({ text, q }: { text: string; q?: string }) {
  if (!q) return <>{text}</>;
  const parts = text.split(new RegExp(`(${q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "ig"));
  return (
    <>
      {parts.map((p, i) =>
        p.toLowerCase() === q.toLowerCase() ? (
          <mark key={i} className="rounded bg-amber-100 px-0.5 text-ink">
            {p}
          </mark>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

async function Explorer({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await connection();
  const filters = parseFilters(await searchParams);
  const [{ rows, total }, summary, ratings, families, runs] = await Promise.all([
    listReviews(filters),
    getReviewSummary(),
    ratingCounts(),
    feeFamilyCounts(),
    getDashboardRuns(),
  ]);
  const insights = runs.withOutputs ? await loadArtifact<Insights>(db(), runs.withOutputs, "insights") : null;
  const pages = Math.max(1, Math.ceil(total / REVIEWS_PAGE_SIZE));
  const select = "h-10 w-full rounded-lg border-0 bg-indigo-50/70 px-3 text-sm text-ink ring-1 ring-indigo-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
  const themeTones: PillTone[] = ["red", "indigo", "amber", "emerald", "slate", "slate"];

  return (
    <div className="space-y-6">
      {insights && (
        <Panel className="p-6">
          <ReviewSieve insights={insights} compact />
        </Panel>
      )}
      <Panel className="p-5">
        <form method="get" action="/reviews" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <label className="grid gap-1.5 text-xs font-medium text-slate-700">
            Source
            <select name="source" defaultValue={filters.source ?? ""} className={select}>
              <option value="">All ({formatNumber(summary.total)})</option>
              <option value="play_store">Play Store ({formatNumber(summary.bySource.play_store)})</option>
              <option value="app_store">App Store ({formatNumber(summary.bySource.app_store)})</option>
            </select>
          </label>
          <label className="grid gap-1.5 text-xs font-medium text-slate-700">
            Star rating
            <select name="rating" defaultValue={filters.rating ? String(filters.rating) : ""} className={select}>
              <option value="">All ratings</option>
              {[1, 2, 3, 4, 5].map((r) => (
                <option key={r} value={r}>
                  {r} ★ ({formatNumber(ratings[r] ?? 0)})
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1.5 text-xs font-medium text-slate-700">
            Dataset
            <select name="dataset" defaultValue={filters.dataset ?? ""} className={select}>
              <option value="">All</option>
              <option value="seed">{DATASET_LABEL.seed}</option>
              <option value="scraped">{DATASET_LABEL.scraped}</option>
            </select>
          </label>
          <label className="grid gap-1.5 text-xs font-medium text-slate-700 lg:col-span-2">
            Search
            <span className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
              <input name="q" defaultValue={filters.q} placeholder="e.g. brokerage, DP charge, deducted" className={cn(select, "pl-9")} />
            </span>
          </label>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4 sm:col-span-2 lg:col-span-5">
            <p className="font-mono text-xs text-emerald-deep">
              Rolling {summary.window.weeks} weeks ({formatDate(summary.window.start)} – {formatDate(summary.window.end)})
            </p>
            <p className="text-sm text-slate-600" aria-live="polite">
              Displaying <span className="font-semibold text-ink">{formatNumber(total)}</span> matching reviews
            </p>
            <div className="flex gap-2">
              <Link href="/reviews" className="rounded-lg px-3 py-1.5 text-xs font-semibold text-emerald-deep hover:bg-emerald-50">
                Reset filters
              </Link>
              <button type="submit" className="rounded-full bg-emerald-brand px-4 py-1.5 text-xs font-semibold text-ink shadow-sm">
                Apply
              </button>
            </div>
          </div>
        </form>
      </Panel>

      <div className="grid gap-6 xl:grid-cols-12">
        <Panel className="overflow-hidden xl:col-span-8">
          <div className="flex items-center justify-between border-b border-line bg-indigo-50/40 px-5 py-3">
            <h2 className="font-heading text-base font-semibold text-ink">Reviews</h2>
            <span className="font-mono text-[11px] text-slate-500">
              page {formatNumber(filters.page)} of {formatNumber(pages)}
            </span>
          </div>
          {rows.length === 0 ? (
            <p className="p-10 text-center text-sm text-slate-500">No reviews match these filters.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-[11px] uppercase tracking-[0.06em] text-slate-500">
                    <th className="px-5 py-3 font-semibold">Source</th>
                    <th className="px-3 py-3 font-semibold">Rating</th>
                    <th className="px-3 py-3 font-semibold">Date</th>
                    <th className="px-3 py-3 font-semibold">Review</th>
                    <th className="px-5 py-3 font-semibold">Fee</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((r) => {
                    const fam = familyOf(r.text);
                    return (
                      <tr key={r.id} className="align-top hover:bg-slate-50">
                        <td className="px-5 py-4">
                          <span className="flex items-center gap-1.5 font-mono text-xs text-ink">
                            {r.source === "play_store" ? <Smartphone className="size-4 text-emerald-deep" aria-hidden /> : <Apple className="size-4 text-agent" aria-hidden />}
                            {SOURCE_LABEL[r.source]}
                          </span>
                          {r.dataset === "seed" && <span className="mt-1 inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">initial</span>}
                        </td>
                        <td className="px-3 py-4">
                          <span className="flex items-center gap-1 font-mono text-xs font-medium" aria-label={`${r.rating} out of 5`}>
                            <Star className="size-3.5 fill-gate text-gate" aria-hidden /> {r.rating}.0
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-4 font-mono text-xs text-slate-500">{formatDate(r.reviewedAt)}</td>
                        <td className="max-w-xl px-3 py-4 leading-relaxed text-slate-700">
                          &ldquo;<Highlight text={r.text} q={filters.q} />&rdquo;
                        </td>
                        <td className="px-5 py-4">{fam ? <Pill tone="red">{fam}</Pill> : <span className="text-xs text-slate-400">—</span>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {pages > 1 && (
            <nav aria-label="Pagination" className="flex items-center justify-between border-t border-line bg-slate-50 px-5 py-3 text-sm">
              <span className="font-mono text-xs text-slate-500">
                {formatNumber((filters.page - 1) * REVIEWS_PAGE_SIZE + 1)}–{formatNumber(Math.min(total, filters.page * REVIEWS_PAGE_SIZE))} of {formatNumber(total)}
              </span>
              <span className="flex gap-2">
                {filters.page > 1 && (
                  <Link href={pageHref(filters, filters.page - 1)} className="rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-700 ring-1 ring-line hover:bg-white">
                    Previous
                  </Link>
                )}
                <span className="rounded-lg bg-emerald-deep px-3 py-1.5 text-xs font-semibold text-white">{filters.page}</span>
                {filters.page < pages && (
                  <Link href={pageHref(filters, filters.page + 1)} className="rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-700 ring-1 ring-line hover:bg-white">
                    Next
                  </Link>
                )}
              </span>
            </nav>
          )}
        </Panel>

        <div className="space-y-6 xl:col-span-4">
          <Panel className="p-5">
            <h2 className="font-heading text-base font-semibold text-ink">Theme breakdown</h2>
            {insights ? (
              <>
                <p className="mt-0.5 text-xs text-slate-500">
                  From the latest run · {reviewCounts(insights).short}
                </p>
                <div className="mt-4 flex h-2.5 overflow-hidden rounded-full">
                  {insights.themes.map((t, i) => (
                    <span key={t.id} title={`${t.label} ${t.sharePct}%`} className={cn("h-full", ["bg-red-500", "bg-agent", "bg-gate", "bg-emerald-brand", "bg-slate-400", "bg-slate-300"][i] ?? "bg-slate-300")} style={{ width: `${t.sharePct}%` }} />
                  ))}
                </div>
                <ul className="mt-4 space-y-2">
                  {insights.themes.map((t, i) => (
                    <li key={t.id} className="rounded-xl bg-slate-50 p-3 ring-1 ring-line">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-medium text-ink">{t.label}</p>
                        <span className="shrink-0 font-mono text-xs font-medium text-slate-700">{formatNumber(t.count)}</span>
                      </div>
                      <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
                        <span>Negative share</span>
                        <span className="font-mono">{t.negSharePct}%</span>
                      </div>
                      <div className="mt-1.5">
                        <ShareBar pct={t.negSharePct} tone={themeTones[i] ?? "slate"} />
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="mt-2 text-sm text-slate-500">Appears after the first run.</p>
            )}
          </Panel>

          <Panel className="p-5">
            <h2 className="flex items-center gap-2 font-heading text-base font-semibold text-ink">
              <Radar className="size-5 text-emerald-deep" aria-hidden /> Fee mentions
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">Mentions in the last 12 weeks.</p>
            <ul className="mt-4 space-y-2">
              {families.map((f) => (
                <li key={f.family}>
                  <Link
                    href={`/reviews?q=${encodeURIComponent(f.phrases[0])}`}
                    className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2.5 ring-1 ring-line hover:bg-slate-100"
                  >
                    <span className="font-mono text-xs text-ink">{f.family}</span>
                    <span className={cn("font-mono text-xs font-medium", f.count >= appConfig.analysis.minFeeMentions ? "text-red-600" : "text-slate-500")}>
                      {formatNumber(f.count)} matches
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
    </div>
  );
}
