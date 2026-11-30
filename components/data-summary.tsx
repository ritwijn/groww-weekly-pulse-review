import { connection } from "next/server";
import { formatDate, formatDateTimeIst, formatNumber } from "@/lib/format";
import { getReviewSummary } from "@/lib/queries/reviews";

/** The data summary line [UX-1]: what's stored and the analysis window, from the database. */
export async function DataSummary() {
  await connection();
  const s = await getReviewSummary();
  const parts =
    s.total === 0
      ? ["No reviews stored yet"]
      : [
          `${formatNumber(s.total)} reviews`,
          `Play Store ${formatNumber(s.bySource.play_store)} · App Store ${formatNumber(s.bySource.app_store)}`,
          `${formatDate(s.window.start)} – ${formatDate(s.window.end)}`,
          ...(s.lastCollectedAt ? [`updated ${formatDateTimeIst(s.lastCollectedAt)}`] : []),
        ];
  return <p className="mt-5 text-center font-mono text-[11px] text-slate-500">{parts.join(" · ")}</p>;
}
