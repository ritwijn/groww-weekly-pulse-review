import { CalendarClock, Play } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { appConfig } from "@/config/app";
import { isAdmin } from "@/lib/auth/session";
import { formatDateTimeIst, formatNumber } from "@/lib/format";
import { listRuns } from "@/lib/queries/runs";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Runs" };

export default function RunsPage() {
  return (
    <section className="mx-auto max-w-3xl pt-6 sm:pt-10">
      <div className="text-center">
        <h1 className="font-heading text-4xl font-semibold tracking-tight text-ink sm:text-5xl">Runs</h1>
        <p className="mx-auto mt-3 flex items-center justify-center gap-2 text-[15px] text-slate-600">
          <CalendarClock className="size-4 text-emerald-deep" aria-hidden />
          The agents run every Monday at 09:00 IST. Watch any run play back.
        </p>
      </div>
      <Suspense fallback={<p className="mt-10 text-center text-sm text-slate-500">Loading runs…</p>}>
        <RunList />
      </Suspense>
    </section>
  );
}

const STATUS: Record<string, { label: string; cls: string }> = {
  COMPLETED: { label: "Completed", cls: "bg-emerald-50 text-emerald-800" },
  AWAITING_APPROVAL: { label: "Waiting for approval", cls: "bg-amber-50 text-amber-800" },
  FAILED: { label: "Failed", cls: "bg-red-50 text-red-700" },
  NEEDS_ATTENTION: { label: "Needs attention", cls: "bg-red-50 text-red-700" },
};
const statusOf = (state: string) => STATUS[state] ?? { label: "Running", cls: "bg-indigo-50 text-indigo-700" };

async function RunList() {
  await connection();
  const admin = await isAdmin();
  const runs = await listRuns(50, { visitor: !admin });
  if (runs.length === 0) {
    return <p className="mt-10 rounded-[22px] bg-white p-10 text-center text-sm text-slate-600 shadow-card ring-1 ring-black/[0.04]">No runs yet. The first one starts {appConfig.schedule.label}.</p>;
  }
  return (
    <ol className="mt-10 space-y-3">
      {runs.map((r) => {
        const status = statusOf(r.state);
        const playable = Boolean(r.feeName) && (r.state === "COMPLETED" || r.state === "AWAITING_APPROVAL");
        return (
          <li key={r.id} className="flex flex-wrap items-center gap-4 rounded-[22px] bg-white p-4 pl-6 shadow-card ring-1 ring-black/[0.04] transition hover:shadow-raised">
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2">
                <span className="font-heading text-base font-semibold text-ink">{formatDateTimeIst(r.startedAt)}</span>
                <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", status.cls)}>{status.label}</span>
                {admin && r.trigger !== "cron" && <span className="text-xs text-slate-500">{r.trigger === "local" ? "Local test" : "Manual"}</span>}
              </p>
              <p className="mt-1 truncate text-sm text-slate-600">
                {r.feeName ? <>Fee issue: <span className="text-ink">{r.feeName}</span></> : (r.error ?? "In progress")}
                {r.reviewCount ? <span className="text-slate-400"> · {formatNumber(r.reviewCount)} reviews</span> : null}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Link href={`/runs/${r.id}`} className="rounded-full px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-black/[0.04] hover:text-ink">
                Details
              </Link>
              {playable && (
                <Link href={`/runs/${r.id}?play=${r.id.slice(0, 8)}`} className="inline-flex items-center gap-1.5 rounded-full bg-emerald-brand px-4 py-2 text-sm font-semibold text-ink shadow-sm hover:shadow-[0_0_0_3px_rgba(0,208,156,0.2)]">
                  <Play className="size-4" aria-hidden /> Watch
                </Link>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
