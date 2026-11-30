import { ShieldCheck } from "lucide-react";
import { connection } from "next/server";
import { formatDate, formatDateTimeIst, formatNumber } from "@/lib/format";
import { getReviewSummary } from "@/lib/queries/reviews";

/** Top status strip: the data summary line [UX-1], in mono, on every page. */
export async function StatusStrip() {
  await connection();
  const s = await getReviewSummary();
  const parts =
    s.total === 0
      ? ["No reviews stored yet"]
      : [
          `${formatNumber(s.total)} reviews stored`,
          `Play Store ${formatNumber(s.bySource.play_store)}`,
          `App Store ${formatNumber(s.bySource.app_store)}`,
          `analysis window ${formatDate(s.window.start)} – ${formatDate(s.window.end)} (${s.window.weeks} weeks)`,
          ...(s.lastCollectedAt ? [`last collected ${formatDateTimeIst(s.lastCollectedAt)}`] : []),
        ];
  return (
    <div className="border-b border-indigo-100 bg-indigo-50/60">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-4 py-1 font-mono text-[11px] text-slate-600 sm:px-8">
        <p className="flex min-w-0 items-center gap-2 truncate">
          <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-emerald-brand animate-pulse-dot" />
          <span className="truncate">{parts.join(" · ")}</span>
        </p>
        <p className="hidden shrink-0 items-center gap-1 xl:flex">
          <ShieldCheck className="size-3.5 text-emerald-deep" aria-hidden />
          PII scrubbed before storage
        </p>
      </div>
    </div>
  );
}
