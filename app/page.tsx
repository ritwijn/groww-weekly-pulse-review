import { ArrowRight, Clock, Coins, FileText, Film, Gavel, Lightbulb, Mail, MessagesSquare, Terminal, Workflow } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { CopyButton, DownloadButton } from "@/components/copy-button";
import { ExplainerView } from "@/components/explainer-view";
import { MetricCard, Panel, Pill } from "@/components/kit";
import { PipelineStrip } from "@/components/pipeline-strip";
import { PulseView } from "@/components/pulse-view";
import { RunStatus } from "@/components/run-status";
import type { LiveEvent } from "@/components/workflow/graph-model";
import { appConfig } from "@/config/app";
import { formatDateTimeIst, formatNumber } from "@/lib/format";
import { getDashboardRuns, getRunOverview } from "@/lib/queries/dashboard";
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

async function Dashboard() {
  await connection();
  const { latestId, withOutputs } = await getDashboardRuns();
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

  return (
    <div className="space-y-8">
      {/* Status banner: amber when the human gate is waiting, otherwise the plain-language status. */}
      {waiting ? (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-amber-50 p-4 ring-1 ring-amber-200">
          <div className="flex items-center gap-4">
            <span className="grid size-12 place-items-center rounded-xl bg-gate text-amber-950">
              <Gavel className="size-6" aria-hidden />
            </span>
            <div>
              <p className="flex flex-wrap items-center gap-2">
                <Pill tone="amber" dot>
                  HUMAN APPROVAL REQUIRED
                </Pill>
                <span className="font-mono text-[11px] text-slate-600">Run {run.id.slice(0, 8)}</span>
              </p>
              <p className="mt-1 text-[15px] text-ink">
                <span className="font-semibold text-amber-700">Waiting for approval.</span> Nothing has been logged or drafted yet.
              </p>
            </div>
          </div>
          <Link
            href={`/runs/${run.id}/approve`}
            className="inline-flex items-center gap-2 rounded-lg bg-gate px-4 py-2 text-sm font-semibold text-amber-950 shadow-sm hover:bg-amber-400"
          >
            Review &amp; approve MCP actions <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
      ) : (
        <RunStatus state={run.state as RunStateName} error={run.error} doc={latest.proposals.doc?.status} email={latest.proposals.email?.status} trigger={run.trigger} />
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Pipeline run"
          icon={<Terminal className="size-4" />}
          value={<Link href={`/runs/${run.id}`} className="hover:underline">#{run.id.slice(0, 8)}</Link>}
          hint={`${run.trigger === "cron" ? "Weekly scheduled run" : run.trigger === "local" ? "Local test run" : "Manual run"} · ${formatDateTimeIst(run.startedAt)}`}
        />
        <MetricCard label="Cycle duration" icon={<Clock className="size-4" />} tone="indigo" value={fmtDuration(latest.durationMs)} hint={`${formatNumber(latest.usage.tokens)} tokens`} />
        <MetricCard
          label="Inference cost"
          icon={<Coins className="size-4" />}
          tone="emerald"
          value={`$${latest.usage.costUsd.toFixed(2)}`}
          hint={<span className="text-emerald-deep">{latest.usage.models.map((m) => m.split("/").pop()).join(", ") || "—"}</span>}
        />
        <MetricCard
          label="Reviews analyzed"
          icon={<MessagesSquare className="size-4" />}
          tone="amber"
          value={latest.insights ? formatNumber(latest.insights.review_count) : run.reviewCount ? formatNumber(run.reviewCount) : "—"}
          hint={latest.insights?.sampled ? `${formatNumber(latest.insights.sample_size)} classified (sample)` : "12-week window"}
        />
      </div>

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
                <p className="mt-1 text-sm text-slate-600">
                  {shown.run.id !== run.id ? `From the run on ${formatDateTimeIst(shown.run.startedAt)} · ` : ""}≤250 words, every number computed in code.
                </p>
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

      <Panel className="p-6">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="flex flex-wrap items-center gap-3 font-heading text-2xl font-semibold text-ink">
              <Workflow className="size-6 text-agent" aria-hidden />
              Agent pipeline lifecycle
            </h2>
            <p className="mt-1 text-sm text-slate-600">Latest run, step by step. Click any step for its live trace.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/watch" className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-brand px-3 py-1.5 text-xs font-semibold text-ink shadow-sm">
              <Film className="size-4" aria-hidden /> Watch the agents work (replay)
            </Link>
            <Link href="/pulse-log" className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-agent-deep ring-1 ring-indigo-100 hover:bg-indigo-100">
              <FileText className="size-4" aria-hidden /> Pulse Log
            </Link>
            <Link href="/drafts" className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-agent-deep ring-1 ring-indigo-100 hover:bg-indigo-100">
              <Mail className="size-4" aria-hidden /> Email drafts
            </Link>
            <Link href="/approve" className="inline-flex items-center gap-1.5 rounded-lg bg-gate px-3 py-1.5 text-xs font-semibold text-amber-950 hover:bg-amber-400">
              <Gavel className="size-4" aria-hidden /> Approval gate
            </Link>
          </div>
        </div>
        <PipelineStrip events={latest.events as LiveEvent[]} runId={run.id} />
      </Panel>
    </div>
  );
}
