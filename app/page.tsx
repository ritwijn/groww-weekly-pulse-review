import { ArrowRight, FileText, Lightbulb } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { CopyButton, DownloadButton } from "@/components/copy-button";
import { ExplainerView } from "@/components/explainer-view";
import { HeaderRunNow } from "@/components/header-run-now";
import { Panel, Pill } from "@/components/kit";
import { PulseView } from "@/components/pulse-view";
import { RunStatus } from "@/components/run-status";
import { type WeekStep, WeekSteps } from "@/components/week-steps";
import { appConfig } from "@/config/app";
import { formatDateTimeIst, formatNumber } from "@/lib/format";
import { isAdmin } from "@/lib/auth/session";
import { getDashboardRuns, getRunOverview } from "@/lib/queries/dashboard";
import { countWords } from "@/lib/render/markdown";
import type { RunStateName } from "@/lib/ui/status";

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

const STEP_TITLES = ["Collect reviews", "Find themes", "Write the update", "Approve & save"];
const STEP_INTROS = ["Play Store and App Store", "Up to 5 themes, top 3 ranked", "Pulse and fee explainer", "Pulse Log and email draft"];

/** Visitors see the steps and Run now; the results appear at the end of the run they start. */
function VisitorDashboard({ hasRun }: { hasRun: boolean }) {
  return (
    <section className="rounded-3xl border border-line bg-white px-6 py-12 shadow-card sm:px-10">
      <div className="mx-auto max-w-3xl text-center">
        <h1 className="font-heading text-3xl font-semibold tracking-tight text-ink sm:text-4xl">Groww Weekly Pulse</h1>
        <p className="mt-2 text-slate-600">AI agents read Groww app reviews, find the top issues, explain the most confusing fee, and draft the weekly team update.</p>
      </div>
      <div className="mx-auto mt-10 max-w-4xl">
        <WeekSteps steps={STEP_TITLES.map((title, i) => ({ title, detail: STEP_INTROS[i], state: "todo" as const }))} />
      </div>
      <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
        {hasRun ? (
          <Suspense fallback={null}>
            <HeaderRunNow large />
          </Suspense>
        ) : (
          <p className="text-sm text-slate-600">The first run starts {appConfig.schedule.label}.</p>
        )}
        <Link href="/about" className="inline-flex items-center rounded-xl px-4 py-2.5 text-sm font-semibold text-agent-deep ring-1 ring-indigo-100 hover:bg-indigo-50">
          How it works
        </Link>
      </div>
    </section>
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

  const state = run.state as RunStateName;
  const steps = weekSteps(state, latest, shown);
  const failed = state === "FAILED" || state === "NEEDS_ATTENTION";

  return (
    <div className="space-y-8">
      <section className="rounded-3xl border border-line bg-white px-6 py-8 shadow-card sm:px-10">
        <div className="mx-auto max-w-3xl text-center">
          <h1 className="font-heading text-3xl font-semibold tracking-tight text-ink sm:text-4xl">This week&rsquo;s pulse</h1>
          <p className="mt-2 text-slate-600">Groww reviews turned into top issues, a fee explainer, and a team update.</p>
        </div>
        <div className="mx-auto mt-8 max-w-4xl">
          <WeekSteps steps={steps} />
        </div>
        {failed && (
          <div className="mx-auto mt-6 max-w-3xl">
            <RunStatus state={state} error={run.error} doc={latest.proposals.doc?.status} email={latest.proposals.email?.status} trigger={run.trigger} />
          </div>
        )}
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          {waiting ? (
            <Link
              href={`/runs/${run.id}/approve`}
              className="inline-flex items-center gap-2 rounded-xl bg-gate px-5 py-2.5 text-sm font-semibold text-amber-950 shadow-sm hover:bg-amber-400"
            >
              Review &amp; approve <ArrowRight className="size-4" aria-hidden />
            </Link>
          ) : (
            <Suspense fallback={null}>
              <HeaderRunNow large />
            </Suspense>
          )}
          <Link href={`/runs/${run.id}`} className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-semibold text-agent-deep ring-1 ring-indigo-100 hover:bg-indigo-50">
            See how the agents worked
          </Link>
        </div>
        <p className="mt-4 text-center font-mono text-[11px] text-slate-500">
          {run.trigger === "cron" ? "Weekly run" : "Run"} {formatDateTimeIst(run.startedAt)} · {fmtDuration(latest.workMs)} · ${latest.usage.costUsd.toFixed(2)}
        </p>
      </section>

      {shown?.insights && shown.pulse && shown.explainer ? (
        <div className="grid gap-6 xl:grid-cols-12">
          <Panel className="p-6 xl:col-span-7">
            <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="flex flex-wrap items-center gap-3 font-heading text-2xl font-semibold text-ink">
                  <FileText className="size-6 text-emerald-deep" aria-hidden />
                  Weekly Product Pulse
                  <Pill tone="emerald">Week of {shown.insights.run_date}</Pill>
                </h2>
                {shown.run.id !== run.id && <p className="mt-1 text-sm text-slate-600">From the run on {formatDateTimeIst(shown.run.startedAt)}</p>}
              </div>
              <div className="flex gap-2">
                <CopyButton text={shown.pulse.markdown} label="Copy .md" done="Pulse copied" />
                <DownloadButton text={shown.pulse.markdown} filename={`weekly-pulse-${shown.insights.run_date}.md`} label="Download" />
              </div>
            </div>
            <PulseView insights={shown.insights} draft={shown.pulse.draft} markdown={shown.pulse.markdown} quotes={shown.quotes} />
          </Panel>

          <Panel className="h-fit p-6 xl:col-span-5">
            <div className="mb-4 flex items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <Lightbulb className="size-5 text-agent" aria-hidden />
                <Pill tone="indigo">Fee explainer</Pill>
              </span>
              <span className="font-mono text-[11px] text-slate-500">{shown.explainer.explainer.bullets.length} bullets</span>
            </div>
            <ExplainerView explainer={shown.explainer.explainer} />
            <div className="mt-5 flex justify-end">
              <CopyButton text={shown.explainer.markdown} label="Copy snippet for support" done="Support snippet copied" variant="indigo" />
            </div>
          </Panel>
        </div>
      ) : (
        <Panel className="p-10 text-center text-sm text-slate-600">The first pulse appears once a run finishes its analysis.</Panel>
      )}

    </div>
  );
}

type Overview = NonNullable<Awaited<ReturnType<typeof getRunOverview>>>;

const ORDER: Partial<Record<RunStateName, number>> = { QUEUED: 0, COLLECTING: 0, ANALYZING: 1, WRITING: 2, REVIEWING: 2, PUBLISHING: 2, AWAITING_APPROVAL: 3, COMPLETED: 4 };

/** Four plain steps for the latest run; details come from the latest run that produced outputs. */
function weekSteps(state: RunStateName, latest: Overview, shown: Overview | null): WeekStep[] {
  const failed = state === "FAILED" || state === "NEEDS_ATTENTION";
  // Where a failed run stopped: the step after the last artifact it produced.
  const at = failed ? (latest.pulse ? 3 : latest.insights ? 2 : latest.run.reviewCount ? 1 : 0) : (ORDER[state] ?? 0);
  const ins = shown?.insights;
  const doc = shown?.proposals.doc?.status;
  const email = shown?.proposals.email?.status;
  const detail = [
    ins ? `${formatNumber(ins.review_count)} reviews, both stores` : "Play Store and App Store",
    ins ? `Top 3 of ${ins.themes.filter((t) => t.kind !== "other").length} themes${ins.sampled ? ` · ${formatNumber(ins.sample_size)} sampled` : ""}` : "Up to 5 themes, top 3 ranked",
    shown?.pulse && shown.explainer ? `${countWords(shown.pulse.markdown)}-word pulse · ${shown.explainer.explainer.bullets.length}-point fee note` : "Pulse and fee explainer",
    doc === "executed" && email === "executed" ? "Logged and drafted" : "Pulse Log and email draft",
  ];
  return STEP_TITLES.map((title, i) => ({
    title,
    detail: detail[i],
    state: i < at ? "done" : i === at ? (failed ? "failed" : state === "AWAITING_APPROVAL" ? "waiting" : state === "COMPLETED" ? "done" : "active") : "todo",
  }));
}
