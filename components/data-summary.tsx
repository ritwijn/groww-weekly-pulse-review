import { connection } from "next/server";
import { formatDate, formatNumber } from "@/lib/format";
import { getReviewSummary } from "@/lib/queries/reviews";

/** What's stored, as a plain sentence [UX-1]. Counts come from the database. */
export async function DataSummary() {
  await connection();
  const s = await getReviewSummary();
  if (s.total === 0) return <p className="mt-8 text-sm text-slate-500">No reviews are stored yet.</p>;
  return (
    <p className="mt-10 max-w-[60ch] text-sm leading-relaxed text-slate-500">
      {formatNumber(s.total)} reviews from the last 12 weeks are on file: {formatNumber(s.bySource.play_store)} from the Play Store and{" "}
      {formatNumber(s.bySource.app_store)} from the App Store, {formatDate(s.window.start)} to {formatDate(s.window.end)}.
    </p>
  );
}
