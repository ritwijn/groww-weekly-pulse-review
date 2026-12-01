import { ArrowRight, Check } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { HeaderRunNow } from "@/components/header-run-now";
import { Panel } from "@/components/kit";
import { WeekBrief } from "@/components/week-brief";
import { RunStatus } from "@/components/run-status";
import { docDestinations, draftDestinations } from "@/components/saved-to";
import { DataSummary } from "@/components/data-summary";
import { ReviewTape } from "@/components/review-tape";
import { AgentFlowPreview } from "@/components/agent-flow-preview";
import { StagePreview } from "@/components/stage-preview";
import { appConfig } from "@/config/app";
import { formatDateTimeIst } from "@/lib/format";
import { isAdmin } from "@/lib/auth/session";
import { getDashboardRuns, getRunOverview } from "@/lib/queries/dashboard";
import { runOutputs } from "@/lib/queries/runs";
import type { RunStateName } from "@/lib/ui/status";
import { cn } from "@/lib/utils";

export default function DashboardPage() {
  return (
    <Suspense fallback={<p className="text-sm text-slate-500">Loading the latest run…</p>}>
      <Dashboard />
    </Suspense>
  );
}

const fmtDuration = (ms: number) => {
  const s = Math.round(ms / 1000);
  return s >= 60 ? `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s` : `${s}s`;
};

const OUTPUTS = [
  { title: "A weekly pulse", text: "The top 3 issues, three real quotes, and three things to do next, in under 250 words." },
  { title: "A fee explainer", text: "The charge users misread most, in up to six facts from Groww's own pages." },
  { title: "Saved after approval", text: "A Google Doc entry and an email draft, written only once a person approves." },
];

/** Visitors: the review tape, what the app does, how a run works, and Run now. Results come after a run. */
function VisitorDashboard({ hasRun }: { hasRun: boolean }) {
  return (
    <div className="pb-10">
      <div className="-mx-4 -mt-8 sm:-mx-8">
        <Suspense fallback={<div className="h-11 border-y border-line" />}>
          <ReviewTape />
        </Suspense>
      </div>

      <section className="grid gap-12 pt-14 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-16 lg:pt-20">
        <div>
          <h1 className="font-heading text-[clamp(2.4rem,5vw,4.1rem)] font-extrabold leading-[1.02] tracking-[-0.03em] text-ink">
            Every Monday, AI agents read Groww&rsquo;s reviews and write the product update.
          </h1>
          <p className="mt-6 max-w-[56ch] text-lg leading-relaxed text-slate-700">
            They sort thousands of app-store reviews, find what&rsquo;s going wrong, explain the fee users misread most, and wait for a person to
            approve before anything is saved.
          </p>
          <div className="mt-9 flex flex-wrap items-center gap-6">
            {hasRun ? (
              <Suspense fallback={null}>
                <HeaderRunNow large />
              </Suspense>
            ) : (
              <span className="text-sm text-slate-600">The first run is {appConfig.schedule.label}.</span>
            )}
            <Link href="/about" className="text-[15px] font-semibold text-ink underline decoration-line decoration-2 underline-offset-[6px] hover:decoration-ink">
              How it works
            </Link>
          </div>
          <Suspense fallback={null}>
            <DataSummary />
          </Suspense>
        </div>

        <div>
          <h2 className="font-heading text-lg font-bold text-ink">How a run works</h2>
          <p className="mt-1 text-sm text-slate-600">The agents in the order they work. Two tracks run in parallel.</p>
          <div className="mt-6 hidden sm:block">
            <AgentFlowPreview />
          </div>
          {/* On phones the graph would be too cramped, so the four steps are listed instead. */}
          <div className="mt-5 border-t-2 border-ink sm:hidden">
            <StagePreview />
          </div>
        </div>
      </section>

      <section aria-label="What a run produces" className="mt-20 grid border-t border-line sm:grid-cols-3">
        {OUTPUTS.map(({ title, text }, i) => (
          <div key={title} className={cn("py-6 sm:px-6", i > 0 && "border-t border-line sm:border-t-0 sm:border-l", i === 0 && "sm:pl-0")}>
            <h3 className="font-heading text-base font-bold text-ink">{title}</h3>
            <p className="mt-2 max-w-[38ch] text-[15px] leading-relaxed text-slate-600">{text}</p>
          </div>
        ))}
      </section>
    </div>
  );
}

async function Dashboard() {
  await connection();
  const [{ latestId, withOutputs }, admin] = await Promise.all([getDashboardRuns(), isAdmin()]);
  if (!admin) return <VisitorDashboard hasRun={Boolean(withOutputs)} />;
  if (!latestId) {
    return (
      <Panel className="p-10 text-center">
        <p className="font-heading text-xl font-semibold">No runs yet</p>
        <p className="mt-2 text-sm text-slate-600">
          The first run starts {appConfig.schedule.label}, or when an admin clicks Run now. See{" "}
          <Link href="/about" className="font-medium text-agent-deep underline underline-offset-4">
            How it works
          </Link>
          .
        </p>
      </Panel>
    );
  }
  const latest = await getRunOverview(latestId);
  const shown = withOutputs && withOutputs !== latestId ? await getRunOverview(withOutputs) : latest;
  if (!latest) return null;
  const { run } = latest;
  const waiting = run.state === "AWAITING_APPROVAL";

  const outputs = shown ? await runOutputs(shown.run.id) : { doc: null, draft: null };
  const saved = [...docDestinations(outputs.doc), ...draftDestinations(outputs.draft)];
  const state = run.state as RunStateName;
  const failed = state === "FAILED" || state === "NEEDS_ATTENTION";

  const ins = shown?.insights;
  const pulse = shown?.pulse;
  const weekLabel = ins
    ? new Date(`${ins.run_date}T00:00:00Z`).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      })
    : null;
  const savedPhrase: Record<string, string> = {
    "Pulse Log": "the Pulse Log",
    "Google Doc": "the Google Doc",
    "Email draft": "an email draft",
    Gmail: "Gmail drafts",
  };

  return (
    <div className="space-y-14 pb-8">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-5">
        <p className="max-w-2xl text-sm text-slate-600">
          {weekLabel && <span className="font-semibold text-ink">Week of {weekLabel}. </span>}
          The last run started {formatDateTimeIst(run.startedAt)}, took {fmtDuration(latest.workMs)} and cost
          ${latest.usage.costUsd.toFixed(2)}.
        </p>
        <div className="flex items-center gap-2">
          <Link
            href={`/runs/${run.id}`}
            className="rounded px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-black/[0.04] hover:text-ink"
          >
            See the run
          </Link>
          {waiting ? (
            <Link
              href={`/runs/${run.id}/approve`}
              className="inline-flex items-center gap-2 rounded bg-gate px-5 py-2 text-sm font-semibold text-amber-950 hover:bg-amber-400"
            >
              Review &amp; approve <ArrowRight className="size-4" aria-hidden />
            </Link>
          ) : (
            <Suspense fallback={null}>
              <HeaderRunNow />
            </Suspense>
          )}
        </div>
      </header>

      {failed && (
        <RunStatus
          state={state}
          error={run.error}
          doc={latest.proposals.doc?.status}
          email={latest.proposals.email?.status}
          trigger={run.trigger}
        />
      )}

      {ins && pulse && shown?.explainer ? (
        <>
          <WeekBrief insights={ins} pulse={pulse} explainer={shown.explainer} quotes={shown.quotes} />

          {saved.length > 0 && (
            <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 border-t border-line pt-6 text-sm text-slate-600">
              <Check className="size-4 text-emerald-deep" aria-hidden />
              This week&rsquo;s update was saved to
              {saved.map((d, i) => (
                <span key={d.label}>
                  {d.href.startsWith("http") ? (
                    <a
                      href={d.href}
                      target="_blank"
                      rel="noreferrer"
                      className="font-semibold text-ink underline decoration-emerald-deep/40 underline-offset-4 hover:decoration-emerald-deep"
                    >
                      {savedPhrase[d.label] ?? d.label}
                    </a>
                  ) : (
                    <Link
                      href={d.href}
                      className="font-semibold text-ink underline decoration-emerald-deep/40 underline-offset-4 hover:decoration-emerald-deep"
                    >
                      {savedPhrase[d.label] ?? d.label}
                    </Link>
                  )}
                  {i < saved.length - 2 ? "," : i === saved.length - 2 ? " and" : "."}
                </span>
              ))}
            </p>
          )}
        </>
      ) : (
        <p className="text-slate-600">The first pulse appears once a run finishes its analysis.</p>
      )}
    </div>
  );
}
