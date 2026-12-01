import { ArrowRight, Check, FileText, Lightbulb, Mail } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { type ReactNode, Suspense } from "react";
import { HeaderRunNow } from "@/components/header-run-now";
import { Panel } from "@/components/kit";
import { WeekBrief } from "@/components/week-brief";
import { RunStatus } from "@/components/run-status";
import { docDestinations, draftDestinations } from "@/components/saved-to";
import { DataSummary } from "@/components/data-summary";
import { StagePreview } from "@/components/stage-preview";
import { StageList, type WeekStep } from "@/components/week-steps";
import { appConfig } from "@/config/app";
import { formatDateTimeIst } from "@/lib/format";
import { isAdmin } from "@/lib/auth/session";
import { getDashboardRuns, getRunOverview } from "@/lib/queries/dashboard";
import { runOutputs } from "@/lib/queries/runs";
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
        <p className="px-3 pt-1 pb-2 text-xs font-semibold uppercase tracking-[0.08em] text-slate-500">
          {teamLabel}
        </p>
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
            className="rounded-full px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-black/[0.04] hover:text-ink"
          >
            See the run
          </Link>
          {waiting ? (
            <Link
              href={`/runs/${run.id}/approve`}
              className="inline-flex items-center gap-2 rounded-full bg-gate px-5 py-2 text-sm font-semibold text-amber-950 hover:bg-amber-400"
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
