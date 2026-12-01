import { ArrowRight, FileText, Lightbulb, Mail } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { type ReactNode, Suspense } from "react";
import { CopyButton, DownloadButton } from "@/components/copy-button";
import { ExplainerView } from "@/components/explainer-view";
import { HeaderRunNow } from "@/components/header-run-now";
import { Panel, Pill } from "@/components/kit";
import { PulseView } from "@/components/pulse-view";
import { AnalysisSummary } from "@/components/analysis-summary";
import { RunStatus } from "@/components/run-status";
import { docDestinations, draftDestinations, SavedTo } from "@/components/saved-to";
import { DataSummary } from "@/components/data-summary";
import { StagePreview } from "@/components/stage-preview";
import { STEP_TITLES, StageList, type WeekStep } from "@/components/week-steps";
import { appConfig } from "@/config/app";
import { formatDateTimeIst, formatNumber } from "@/lib/format";
import { isAdmin } from "@/lib/auth/session";
import { getDashboardRuns, getRunOverview } from "@/lib/queries/dashboard";
import { runOutputs } from "@/lib/queries/runs";
import { countWords } from "@/lib/render/markdown";
import { reviewCounts } from "@/lib/ui/review-counts";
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

const secondaryLink =
  "inline-flex h-12 items-center justify-center gap-2 rounded-full px-6 text-[15px] font-semibold text-agent-deep ring-1 ring-indigo-200 transition-colors hover:bg-indigo-50";

/** Two columns: what the app does and the main action on the left; the agent team, by stage, on the right. */
function Hero({
  title,
  subtitle,
  steps,
  actions,
  footnote,
  teamLabel = "The agent team",
}: {
  title: string;
  subtitle: string;
  /** The run's stages, or "preview" for the looping visitor animation. */
  steps: WeekStep[] | "preview";
  actions: ReactNode;
  footnote?: ReactNode;
  teamLabel?: string;
}) {
  return (
    <section className="grid items-center gap-10 pt-6 sm:pt-10 lg:grid-cols-[1.1fr_1fr]">
      <div>
        <p className="inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-agent-deep">
          <span aria-hidden className="size-1.5 rounded-full bg-agent animate-pulse-dot" />
          AI agents · every Monday, 09:00 IST
        </p>
        <h1 className="mt-4 font-heading text-4xl font-bold tracking-tight text-ink sm:text-5xl">{title}</h1>
        <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-600">{subtitle}</p>
        <div className="mt-7 flex flex-wrap items-center gap-3">{actions}</div>
        {footnote}
        <Suspense fallback={null}>
          <DataSummary />
        </Suspense>
      </div>
      <div className="rounded-[22px] bg-white p-4 shadow-raised ring-1 ring-black/[0.04] sm:p-5">
        <p className="px-3 pt-1 pb-2 text-xs font-semibold uppercase tracking-[0.08em] text-slate-500">{teamLabel}</p>
        {steps === "preview" ? <StagePreview /> : <StageList steps={steps} />}
      </div>
    </section>
  );
}

const OUTPUTS = [
  {
    icon: FileText,
    title: "Weekly pulse",
    text: "Top 3 themes, 3 real user quotes and 3 action ideas, in under 250 words.",
  },
  {
    icon: Lightbulb,
    title: "Fee explainer",
    text: "The fee users misunderstand most, in up to 6 facts backed by 2 official sources.",
  },
  {
    icon: Mail,
    title: "Team update",
    text: "A Google Doc entry and an email draft, saved only after approval.",
  },
];

/** Visitors see the steps and Run now; the results appear at the end of the run they start. */
function VisitorDashboard({ hasRun }: { hasRun: boolean }) {
  return (
    <div className="space-y-12 pb-6">
      <Hero
        title="Groww Weekly Pulse"
        subtitle="Read Groww app reviews, spot the top issues, explain the most confusing fee, and draft the weekly team update."
        steps="preview"
        actions={
          <>
            {hasRun ? (
              <Suspense fallback={null}>
                <HeaderRunNow large />
              </Suspense>
            ) : (
              <span className="text-sm text-slate-600">First run {appConfig.schedule.label}</span>
            )}
            <Link href="/about" className={secondaryLink}>
              How it works
            </Link>
          </>
        }
      />
      <section aria-label="What you get" className="grid gap-4 sm:grid-cols-3">
        {OUTPUTS.map(({ icon: Icon, title, text }) => (
          <div key={title} className="rounded-[22px] bg-white p-5 shadow-card ring-1 ring-black/[0.04]">
            <span className="grid size-10 place-items-center rounded-full bg-emerald-50 text-emerald-deep">
              <Icon className="size-5" aria-hidden />
            </span>
            <p className="mt-3 font-heading text-base font-semibold text-ink">{title}</p>
            <p className="mt-1 text-sm leading-relaxed text-slate-600">{text}</p>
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
  const steps = weekSteps(state, latest, shown);
  const failed = state === "FAILED" || state === "NEEDS_ATTENTION";

  return (
    <div className="space-y-10">
      <Hero
        title="This week’s pulse"
        subtitle="Groww reviews turned into top issues, a fee explainer, and the weekly team update."
        steps={steps}
        actions={
          <>
            {waiting ? (
              <Link
                href={`/runs/${run.id}/approve`}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-gate px-6 text-[15px] font-semibold text-amber-950 hover:bg-amber-400"
              >
                Review &amp; approve <ArrowRight className="size-4" aria-hidden />
              </Link>
            ) : (
              <Suspense fallback={null}>
                <HeaderRunNow large />
              </Suspense>
            )}
            <Link href={`/runs/${run.id}`} className={secondaryLink}>
              See how the agents worked
            </Link>
          </>
        }
        footnote={
          <>
            {failed && (
              <div className="mx-auto mt-5 max-w-2xl text-left">
                <RunStatus
                  state={state}
                  error={run.error}
                  doc={latest.proposals.doc?.status}
                  email={latest.proposals.email?.status}
                  trigger={run.trigger}
                />
              </div>
            )}
            <p className="mt-4 font-mono text-[11px] text-slate-500">
              Last run {formatDateTimeIst(run.startedAt)} · {fmtDuration(latest.workMs)} · $
              {latest.usage.costUsd.toFixed(2)}
            </p>
          </>
        }
      />

      {shown?.insights && <AnalysisSummary insights={shown.insights} />}

      {saved.length > 0 && <SavedTo title={`Saved for the week of ${shown?.insights?.run_date ?? ""}`} destinations={saved} />}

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
                {shown.run.id !== run.id && (
                  <p className="mt-1 text-sm text-slate-600">
                    From the run on {formatDateTimeIst(shown.run.startedAt)}
                  </p>
                )}
              </div>
              <div className="flex gap-2">
                <CopyButton text={shown.pulse.markdown} label="Copy .md" done="Pulse copied" />
                <DownloadButton
                  text={shown.pulse.markdown}
                  filename={`weekly-pulse-${shown.insights.run_date}.md`}
                  label="Download"
                />
              </div>
            </div>
            <PulseView
              insights={shown.insights}
              draft={shown.pulse.draft}
              markdown={shown.pulse.markdown}
              quotes={shown.quotes}
            />
          </Panel>

          <Panel className="h-fit p-6 xl:col-span-5">
            <div className="mb-4 flex items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <Lightbulb className="size-5 text-agent" aria-hidden />
                <Pill tone="indigo">Fee explainer</Pill>
              </span>
              <span className="font-mono text-[11px] text-slate-500">
                {shown.explainer.explainer.bullets.length} bullets
              </span>
            </div>
            <ExplainerView explainer={shown.explainer.explainer} />
            <div className="mt-5 flex justify-end">
              <CopyButton
                text={shown.explainer.markdown}
                label="Copy snippet for support"
                done="Support snippet copied"
                variant="indigo"
              />
            </div>
          </Panel>
        </div>
      ) : (
        <Panel className="p-10 text-center text-sm text-slate-600">
          The first pulse appears once a run finishes its analysis.
        </Panel>
      )}
    </div>
  );
}

type Overview = NonNullable<Awaited<ReturnType<typeof getRunOverview>>>;

const ORDER: Partial<Record<RunStateName, number>> = {
  QUEUED: 0,
  COLLECTING: 0,
  ANALYZING: 1,
  WRITING: 2,
  REVIEWING: 2,
  PUBLISHING: 2,
  AWAITING_APPROVAL: 3,
  COMPLETED: 4,
};

/** Four plain steps for the latest run; details come from the latest run that produced outputs. */
function weekSteps(state: RunStateName, latest: Overview, shown: Overview | null): WeekStep[] {
  const failed = state === "FAILED" || state === "NEEDS_ATTENTION";
  // Where a failed run stopped: the step after the last artifact it produced.
  const at = failed
    ? latest.pulse
      ? 3
      : latest.insights
        ? 2
        : latest.run.reviewCount
          ? 1
          : 0
    : (ORDER[state] ?? 0);
  const ins = shown?.insights;
  const doc = shown?.proposals.doc?.status;
  const email = shown?.proposals.email?.status;
  const detail = [
    ins ? `${formatNumber(ins.review_count)} reviews, both stores` : "Play Store and App Store",
    ins
      ? `Top 3 of ${ins.themes.filter((t) => t.kind !== "other").length} themes · ${reviewCounts(ins).short}`
      : "Up to 5 themes, top 3 ranked",
    shown?.pulse && shown.explainer
      ? `${countWords(shown.pulse.markdown)}-word pulse · ${shown.explainer.explainer.bullets.length}-point fee note`
      : "Pulse and fee explainer",
    doc === "executed" && email === "executed" ? "Logged and drafted" : "Pulse Log and email draft",
  ];
  return STEP_TITLES.map((title, i) => ({
    title,
    detail: detail[i],
    state:
      i < at
        ? "done"
        : i === at
          ? failed
            ? "failed"
            : state === "AWAITING_APPROVAL"
              ? "waiting"
              : state === "COMPLETED"
                ? "done"
                : "active"
          : "todo",
  }));
}
