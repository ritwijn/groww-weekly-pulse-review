import { connection } from "next/server";
import { formatDate, formatDateTimeIst, formatNumber } from "@/lib/format";
import { getReviewSummary } from "@/lib/queries/reviews";

/** Data summary line [UX-1]. Reads the database at request time, so render it inside <Suspense>. */
export async function DataSummary() {
  await connection();
  const s = await getReviewSummary();

  if (s.total === 0) {
    return <p className="text-sm text-muted-foreground">No reviews stored yet. The first collection runs on Monday.</p>;
  }

  const parts = [
    `${formatNumber(s.total)} reviews stored`,
    `Play Store ${formatNumber(s.bySource.play_store)}`,
    `App Store ${formatNumber(s.bySource.app_store)}`,
    `analysis window ${formatDate(s.window.start)} – ${formatDate(s.window.end)} (${s.window.weeks} weeks, ${formatNumber(s.window.count)} reviews)`,
  ];
  if (s.lastCollectedAt) parts.push(`last collected ${formatDateTimeIst(s.lastCollectedAt)}`);

  return (
    <p className="text-sm text-muted-foreground">
      {parts.map((part, i) => (
        <span key={part}>
          {i > 0 && <span aria-hidden="true"> · </span>}
          {part}
        </span>
      ))}
    </p>
  );
}

export function DataSummaryFallback() {
  return <p className="h-5 w-full max-w-xl animate-pulse rounded bg-muted" aria-label="Loading data summary" />;
}
