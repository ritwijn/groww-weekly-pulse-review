import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { AdminRunNow } from "@/components/admin-run-now";
import { DataSummary, DataSummaryFallback } from "@/components/data-summary";
import { Markdown } from "@/components/markdown";
import { EmptyState, PageHeader } from "@/components/page-header";
import { RunStatus } from "@/components/run-status";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { appConfig } from "@/config/app";
import { db } from "@/lib/db";
import { formatDateTimeIst } from "@/lib/format";
import { latestProposals } from "@/lib/proposals";
import { latestCompletedRunWithOutputs, latestRun } from "@/lib/queries/runs";
import type { RunStateName } from "@/lib/ui/status";

export default function DashboardPage() {
  return (
    <>
      <PageHeader
        title="Dashboard"
        description="The latest weekly product pulse and fee explainer, produced by a team of AI agents from Groww's public app reviews."
        actions={
          <Suspense fallback={null}>
            <AdminRunNow />
          </Suspense>
        }
      />

      <div className="-mt-4 mb-8">
        <Suspense fallback={<DataSummaryFallback />}>
          <DataSummary />
        </Suspense>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card className="md:col-span-2">
          <CardHeader>
            <CardDescription>Latest run</CardDescription>
            <Suspense fallback={<CardTitle>Loading…</CardTitle>}>
              <LatestRunCard />
            </Suspense>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Schedule</CardDescription>
            <CardTitle>{appConfig.schedule.label}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Vercel may start the run any time within that hour. Admins can also run it on demand (up to{" "}
            {appConfig.limits.manualRunsPerDay} a day).
          </CardContent>
        </Card>
      </div>

      <Suspense fallback={<p className="mt-10 text-sm text-muted-foreground">Loading the latest pulse…</p>}>
        <LatestOutputs />
      </Suspense>
    </>
  );
}

async function LatestRunCard() {
  await connection();
  const run = await latestRun();
  if (!run) return <CardTitle>No runs yet</CardTitle>;
  const proposals = await latestProposals(db(), run.id);
  return (
    <div className="space-y-2">
      <CardTitle>
        <Link href={`/runs/${run.id}`} className="underline underline-offset-4">
          {formatDateTimeIst(run.startedAt)}
        </Link>{" "}
        <span className="text-sm font-normal text-muted-foreground">({run.trigger === "cron" ? "weekly" : "manual"})</span>
      </CardTitle>
      <RunStatus state={run.state as RunStateName} error={run.error} doc={proposals.doc?.status} email={proposals.email?.status} />
      {run.state === "AWAITING_APPROVAL" && (
        <Link href={`/runs/${run.id}/approve`} className="text-sm underline underline-offset-4">
          Review and approve →
        </Link>
      )}
    </div>
  );
}

async function LatestOutputs() {
  await connection();
  const latest = await latestCompletedRunWithOutputs();
  if (!latest) {
    return (
      <section className="mt-10">
        <EmptyState title="No pulse yet">
          The first pulse appears after the first run. See{" "}
          <Link className="underline" href="/about">
            How it works
          </Link>
          .
        </EmptyState>
      </section>
    );
  }
  return (
    <div className="mt-10 grid gap-6 lg:grid-cols-5">
      <section aria-labelledby="latest-pulse" className="rounded-xl border p-5 lg:col-span-3">
        <h2 id="latest-pulse" className="sr-only">
          Latest weekly pulse
        </h2>
        <Markdown>{latest.pulse.markdown}</Markdown>
      </section>
      <section aria-labelledby="latest-explainer" className="rounded-xl border p-5 lg:col-span-2">
        <h2 id="latest-explainer" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Support snippet
        </h2>
        <Markdown>{latest.explainer.markdown}</Markdown>
        <p className="mt-4 text-xs text-muted-foreground">
          From the run on {formatDateTimeIst(latest.run.startedAt)}.{" "}
          <Link href={`/runs/${latest.run.id}`} className="underline underline-offset-4">
            See how it was made
          </Link>
        </p>
      </section>
    </div>
  );
}
