import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { z } from "zod";
import { EmptyState, PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { appConfig } from "@/config/app";
import { DATASET_LABEL, formatDate, formatNumber, SOURCE_LABEL } from "@/lib/format";
import { listReviews, REVIEWS_PAGE_SIZE, type ReviewFilters } from "@/lib/queries/reviews";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Reviews" };

const downloads = [
  { set: "seed", label: "Initial dataset", hint: "the ~12-week backfill the app started with" },
  { set: "scraped", label: "All scraped reviews", hint: "everything collected by the weekly job" },
  { set: "window", label: "Current analysis window", hint: `the last ${appConfig.analysis.windowWeeks} weeks` },
  { set: "all", label: "Everything", hint: "initial dataset + scraped" },
] as const;

const FiltersSchema = z.object({
  source: z.enum(["play_store", "app_store"]).optional().catch(undefined),
  dataset: z.enum(["seed", "scraped"]).optional().catch(undefined),
  rating: z.coerce.number().int().min(1).max(5).optional().catch(undefined),
  q: z.string().trim().max(100).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(10_000).default(1).catch(1),
});

type SearchParams = Record<string, string | string[] | undefined>;

function parseFilters(params: SearchParams): ReviewFilters {
  const flat = Object.fromEntries(
    Object.entries(params).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v || undefined]),
  );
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

export default function ReviewsPage({ searchParams }: PageProps<"/reviews">) {
  return (
    <>
      <PageHeader
        title="Reviews"
        description="Public Groww reviews from the Play Store and App Store. Personal details (phone numbers, emails, IDs, names) are removed before anything is stored. Reviews can't be uploaded through the app."
      />

      <section aria-labelledby="downloads" className="mb-8 rounded-xl border p-4">
        <h2 id="downloads" className="mb-3 font-heading text-sm font-semibold">
          Download as CSV
        </h2>
        <ul className="grid gap-2 sm:grid-cols-2">
          {downloads.map((d) => (
            <li key={d.set} className="text-sm">
              <a className="font-medium underline underline-offset-4" href={`/api/reviews/export?set=${d.set}`} download>
                {d.label}
              </a>
              <span className="text-muted-foreground"> — {d.hint}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-muted-foreground">
          Each run&rsquo;s page will also offer the exact reviews that run analyzed, with their themes.
        </p>
      </section>

      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading reviews…</p>}>
        <ReviewsTable searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function ReviewsTable({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const filters = parseFilters(await searchParams);
  const { rows, total } = await listReviews(filters);
  const pages = Math.max(1, Math.ceil(total / REVIEWS_PAGE_SIZE));

  return (
    <section aria-labelledby="browse">
      <h2 id="browse" className="sr-only">
        Browse reviews
      </h2>
      <form method="get" action="/reviews" className="mb-4 flex flex-wrap items-end gap-3 text-sm">
        <FilterSelect name="source" label="Source" value={filters.source} options={SOURCE_LABEL} />
        <FilterSelect name="dataset" label="Dataset" value={filters.dataset} options={DATASET_LABEL} />
        <FilterSelect
          name="rating"
          label="Rating"
          value={filters.rating ? String(filters.rating) : undefined}
          options={{ "1": "1 ★", "2": "2 ★", "3": "3 ★", "4": "4 ★", "5": "5 ★" }}
        />
        <div className="grid gap-1">
          <label htmlFor="q" className="text-xs text-muted-foreground">
            Contains
          </label>
          <Input id="q" name="q" defaultValue={filters.q} placeholder="e.g. DP charges" className="w-48" />
        </div>
        <button type="submit" className={buttonVariants({ size: "sm" })}>
          Apply
        </button>
        <Link href="/reviews" className={buttonVariants({ size: "sm", variant: "ghost" })}>
          Reset
        </Link>
      </form>

      <p className="mb-2 text-xs text-muted-foreground" aria-live="polite">
        {formatNumber(total)} matching reviews
        {total > 0 && ` · page ${formatNumber(filters.page)} of ${formatNumber(pages)}`}
      </p>

      {rows.length === 0 ? (
        <EmptyState title="No reviews match these filters" />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-28">Date</TableHead>
              <TableHead className="w-24">Source</TableHead>
              <TableHead className="w-16">Rating</TableHead>
              <TableHead>Review</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="align-top text-muted-foreground">{formatDate(r.reviewedAt)}</TableCell>
                <TableCell className="align-top">
                  <div className="flex flex-col items-start gap-1">
                    <span>{SOURCE_LABEL[r.source]}</span>
                    {r.dataset === "seed" && <Badge variant="outline">initial</Badge>}
                  </div>
                </TableCell>
                <TableCell className="align-top" aria-label={`${r.rating} out of 5`}>
                  {r.rating} ★
                </TableCell>
                <TableCell className="whitespace-normal align-top">{r.text}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      {pages > 1 && (
        <nav aria-label="Pagination" className="mt-4 flex items-center justify-between text-sm">
          <PageLink href={pageHref(filters, filters.page - 1)} disabled={filters.page <= 1}>
            ← Newer
          </PageLink>
          <PageLink href={pageHref(filters, filters.page + 1)} disabled={filters.page >= pages}>
            Older →
          </PageLink>
        </nav>
      )}
    </section>
  );
}

function FilterSelect({
  name,
  label,
  value,
  options,
}: {
  name: string;
  label: string;
  value?: string;
  options: Record<string, string>;
}) {
  return (
    <div className="grid gap-1">
      <label htmlFor={name} className="text-xs text-muted-foreground">
        {label}
      </label>
      <select
        id={name}
        name={name}
        defaultValue={value ?? ""}
        className="h-8 rounded-lg border border-input bg-background px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <option value="">All</option>
        {Object.entries(options).map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </div>
  );
}

function PageLink({ href, disabled, children }: { href: string; disabled: boolean; children: React.ReactNode }) {
  if (disabled) {
    return (
      <span aria-disabled="true" className="text-muted-foreground/50">
        {children}
      </span>
    );
  }
  return (
    <Link href={href} className={cn("underline underline-offset-4")}>
      {children}
    </Link>
  );
}
