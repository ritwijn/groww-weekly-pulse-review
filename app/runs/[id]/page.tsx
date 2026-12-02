import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { ExplainerView } from "@/components/explainer-view";
import { MetricCard, Panel, Pill, ShareBar } from "@/components/kit";
import { ReviewSieve } from "@/components/review-sieve";
import { WeekBrief } from "@/components/week-brief";
import { ApprovalDemo } from "@/components/approval-demo";
import { PlaybackStage } from "@/components/playback-stage";
import { PulseView } from "@/components/pulse-view";
import { RunStatus } from "@/components/run-status";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LiveWorkflow, Timeline } from "@/components/workflow/live-workflow";
import type { CollectorSummary } from "@/components/workflow/graph-model";
import type { LiveEvent } from "@/components/workflow/graph-model";
import { db } from "@/lib/db";
import { readEvents } from "@/lib/events";
import { formatDateTimeIst, formatNumber } from "@/lib/format";
import { getRunOverview } from "@/lib/queries/dashboard";
import { reviewCounts } from "@/lib/ui/review-counts";
import { getRunDetail, runGoogleLinks } from "@/lib/queries/runs";
import { isAdmin } from "@/lib/auth/session";
import { rescueBlocker } from "@/lib/runs/rescue";
import { SendToApprovalButton } from "@/components/send-to-approval-button";
import { AppendToDocArgs, CreateEmailDraftArgs } from "@/lib/mcp/contracts";
import { docEntryText } from "@/lib/mcp/doc-text";
import type { RunStateName } from "@/lib/ui/status";

export const metadata: Metadata = { title: "Run" };

const ACTIVE = new Set(["QUEUED", "COLLECTING", "ANALYZING", "WRITING", "REVIEWING", "PUBLISHING"]);

export default function RunPage({ params, searchParams }: PageProps<"/runs/[id]">) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading run…</p>}>
      <RunDetail params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function RunDetail({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const play = (await searchParams).play;
  const autoplay = typeof play === "string" && play.length > 0;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const detail = await getRunDetail(id);
  if (!detail) notFound();
  const { run, insights, pulse, explainer, qa, usage, calls, proposals, approvals, reviewSet, collection } =
    detail;
  const events = (await readEvents(db(), id, 0)).map((e) => ({
    ...e,
    createdAt: e.createdAt.toISOString(),
  })) as LiveEvent[];
  const totalTokens = usage.reduce((t, u) => t + u.inputTokens + u.outputTokens, 0);
  const totalCost = usage.reduce((t, u) => t + Number(u.costUsd ?? 0), 0);

  const overview = await getRunOverview(id);
  const collector: CollectorSummary | undefined =
    run.reviewCount && run.windowStart && run.windowEnd
      ? {
          windowTotal: run.reviewCount,
          windowStart: String(run.windowStart),
          windowEnd: String(run.windowEnd),
          newCount: collection?.totalInserted ?? 0,
          fetched: collection ? Object.values(collection.perSource).reduce((t, r) => t + r.fetched, 0) : 0,
          droppedInCleaning: collection
            ? Object.values(collection.dropped).reduce((t, n) => t + (n ?? 0), 0)
            : 0,
          analyzed: insights?.analyzed_count ?? reviewSet?.analyzedCount,
          tooShort: insights?.excluded_short_count ?? undefined,
          generic: insights?.excluded_generic_count ?? undefined,
        }
      : undefined;
  // Admins can send a run that stopped at QA to approval when its drafts pass every automatic check.
  const rescue =
    run.state === "NEEDS_ATTENTION" && (await isAdmin())
      ? ((await rescueBlocker(db(), id)) ?? "allowed")
      : null;
  const engines = [...new Set(usage.map((u) => u.model.split("/").pop()))].join(", ") || "—";
  const gateLabel =
    run.state === "AWAITING_APPROVAL"
      ? `${[proposals.doc, proposals.email].filter((p) => p?.status === "pending").length} approval(s) required`
      : proposals.doc || proposals.email
        ? `doc ${proposals.doc?.status ?? "—"} · email ${proposals.email?.status ?? "—"}`
        : "not reached";

  if (autoplay) {
    const workflow = (
      <LiveWorkflow
        key={play}
        runId={id}
        initialEvents={events}
        initialActive={false}
        autoplay
        collector={collector}
        playKey={`${id}:${play}`}
      />
    );
    const docArgs = AppendToDocArgs.safeParse(proposals.doc?.payload);
    const emailArgs = CreateEmailDraftArgs.safeParse(proposals.email?.payload);
    const links = await runGoogleLinks(id);
    const approval = docArgs.success ? (
      <ApprovalDemo
        docText={docEntryText(docArgs.data).trim()}
        email={
          emailArgs.success
            ? { to: emailArgs.data.to, subject: emailArgs.data.subject, body: emailArgs.data.body_markdown }
            : null
        }
        docUrl={links.docUrl}
        playKey={`${id}:${play}`}
        runId={id}
      />
    ) : undefined;
    const results =
      insights && pulse && explainer && overview ? (
        <section aria-label="Results" className="space-y-10 border-t border-line pt-10">
          <h2 className="font-heading text-2xl font-bold tracking-tight text-ink">
            This week&rsquo;s results
          </h2>
          <WeekBrief
            insights={insights}
            pulse={pulse}
            explainer={explainer}
            quotes={overview.quotes}
            headingLevel="h2"
          />
          <p className="text-sm">
            <Link href={`/runs/${id}`} className="font-medium text-agent-deep underline underline-offset-4">
              See the full trace
            </Link>
          </p>
        </section>
      ) : (
        <Panel className="p-6 text-sm text-slate-600">This run didn&rsquo;t produce a pulse.</Panel>
      );
    return (
      <>
        <h1 className="mb-6 pt-4 font-heading text-3xl font-bold tracking-tight text-ink sm:text-4xl">
          Running the agents
        </h1>
        <PlaybackStage
          key={play}
          workflow={workflow}
          approval={approval}
          results={results}
          timeline={<Timeline events={events} defaultOpen={false} />}
        />
      </>
    );
  }

  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-heading text-[26px] font-bold tracking-tight text-ink sm:text-[32px]">
            Run of {formatDateTimeIst(run.startedAt)}
          </h1>
          <div className="mt-2">
            <RunStatus
              state={run.state as RunStateName}
              error={run.error}
              sampleSize={reviewSet?.sampleSize}
              doc={proposals.doc?.status}
              email={proposals.email?.status}
              trigger={run.trigger}
            />
          </div>
        </div>
        {(run.state === "AWAITING_APPROVAL" || proposals.doc || proposals.email) && (
          <Link
            href={`/runs/${id}/approve`}
            className={buttonVariants({ className: "bg-gate text-amber-950 hover:bg-amber-400" })}
          >
            {run.state === "AWAITING_APPROVAL" ? "Jump to approval gate" : "Approval page"}
          </Link>
        )}
        {rescue === "allowed" && <SendToApprovalButton runId={id} />}
      </div>
      {typeof rescue === "string" && rescue !== "allowed" && (
        <p className="-mt-3 mb-6 max-w-2xl text-sm text-slate-600">{rescue}</p>
      )}
      <div className="mb-8 grid gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <MetricCard
          label="Trigger"
          value={
            run.trigger === "cron"
              ? "Weekly cron"
              : run.trigger === "local"
                ? "Local test"
                : "Analyze reviews"
          }
          hint={formatDateTimeIst(run.startedAt)}
        />
        <MetricCard label="Inference engine" value={<span className="text-sm">{engines}</span>} />
        <MetricCard
          label="Inference spend"
          value={`$${totalCost.toFixed(2)}`}
          hint={`${formatNumber(totalTokens)} tokens`}
          tone="emerald"
        />
        <MetricCard
          label="Reviews"
          value={reviewSet ? formatNumber(reviewSet.reviewCount) : "—"}
          hint={
            reviewSet
              ? reviewSet.analyzedCount != null
                ? `${formatNumber(reviewSet.sampleSize)} analyzed · ${formatNumber(reviewSet.excludedCount ?? 0)} excluded`
                : `${formatNumber(reviewSet.sampleSize)} classified${reviewSet.sampled ? " (sample)" : ""}`
              : undefined
          }
        />
        <MetricCard
          label="MCP calls"
          value={calls.filter((c) => c.method === "tools/call").length}
          hint="after approval only"
          tone="indigo"
        />
        <MetricCard label="Gate status" value={<span className="text-sm">{gateLabel}</span>} tone="amber" />
      </div>

      <Tabs defaultValue="workflow">
        <TabsList className="mb-4 flex-wrap">
          <TabsTrigger value="workflow">Workflow</TabsTrigger>
          <TabsTrigger value="insights">Insights</TabsTrigger>
          <TabsTrigger value="pulse">Pulse</TabsTrigger>
          <TabsTrigger value="explainer">Explainer</TabsTrigger>
          <TabsTrigger value="mcp">MCP log</TabsTrigger>
          <TabsTrigger value="audit">Audit</TabsTrigger>
        </TabsList>

        <TabsContent value="workflow">
          <LiveWorkflow
            runId={id}
            initialEvents={events}
            initialActive={ACTIVE.has(run.state)}
            approveHref={`/runs/${id}/approve`}
            collector={collector}
          />
        </TabsContent>

        <TabsContent value="insights" className="space-y-6">
          {!insights ? (
            <p className="text-sm text-muted-foreground">Insights appear once the analysis finishes.</p>
          ) : (
            <>
              <ReviewSieve insights={insights} compact />
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Theme</TableHead>
                    <TableHead className="text-right">Reviews</TableHead>
                    <TableHead className="text-right">Share</TableHead>
                    <TableHead className="text-right">Avg ★</TableHead>
                    <TableHead className="text-right">Negative</TableHead>
                    <TableHead className="text-right">Rank</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {insights.themes.map((t) => (
                    <TableRow key={t.id}>
                      <TableCell className="whitespace-normal">
                        <span className="font-medium">{t.label}</span>
                        {insights.top_themes.includes(t.id) && (
                          <Pill tone="emerald" className="ml-2">
                            Top 3
                          </Pill>
                        )}
                        {t.kind === "praise" && (
                          <Pill tone="slate" className="ml-2">
                            praise
                          </Pill>
                        )}
                        <p className="text-xs text-muted-foreground">{t.description}</p>
                        <div className="mt-1.5 max-w-xs">
                          <ShareBar
                            pct={t.sharePct}
                            tone={t.kind === "praise" ? "emerald" : t.id === "T0" ? "slate" : "indigo"}
                          />
                        </div>
                      </TableCell>
                      <TableCell className="text-right">{formatNumber(t.count)}</TableCell>
                      <TableCell className="text-right">{t.sharePct}%</TableCell>
                      <TableCell className="text-right">{t.avgRating}</TableCell>
                      <TableCell className="text-right">{t.negSharePct}%</TableCell>
                      <TableCell className="text-right">{t.rank || "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <p className="text-xs text-muted-foreground">{reviewCounts(insights).long}</p>
              <section>
                <h3 className="mb-2 font-heading text-sm font-semibold">Quotes</h3>
                <ul className="space-y-2 text-sm">
                  {insights.quotes.map((q) => (
                    <li key={q.review_id} className="rounded-lg border p-3">
                      “{q.text}” <span className="text-xs text-muted-foreground">— review {q.review_id}</span>
                    </li>
                  ))}
                </ul>
              </section>
              <section>
                <h3 className="mb-2 font-heading text-sm font-semibold">Fee issue</h3>
                <p className="text-sm">
                  <span className="font-medium">{insights.fee_issue.fee_name}</span> · mentioned in{" "}
                  {formatNumber(insights.fee_issue.mention_count)} reviews
                </p>
                <p className="mt-1 text-sm text-muted-foreground">{insights.fee_issue.confusion_summary}</p>
              </section>
              <a
                className="text-sm underline underline-offset-4"
                href={`/api/reviews/export?set=run&runId=${id}`}
                download
              >
                Download the reviews this run analyzed (CSV, with themes)
              </a>
            </>
          )}
        </TabsContent>

        <TabsContent value="pulse">
          {pulse && insights && overview ? (
            <Panel className="p-6">
              <PulseView
                insights={insights}
                draft={pulse.draft}
                markdown={pulse.markdown}
                quotes={overview.quotes}
              />
            </Panel>
          ) : (
            <p className="text-sm text-muted-foreground">Not written yet.</p>
          )}
          {qa && (
            <p className="mt-4 text-xs text-muted-foreground">
              QA: {qa.status === "pass" ? "passed" : "revisions requested"}. {qa.notes}
            </p>
          )}
        </TabsContent>

        <TabsContent value="explainer">
          {explainer ? (
            <>
              <Panel className="max-w-3xl p-6">
                <ExplainerView explainer={explainer.explainer} />
              </Panel>
              {explainer.fetched?.length ? (
                <p className="mt-4 text-xs text-muted-foreground">
                  Pages fetched this run: {explainer.fetched.map((f) => f.url).join(", ")}
                </p>
              ) : null}
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Not written yet.</p>
          )}
        </TabsContent>

        <TabsContent value="mcp">
          {calls.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No MCP calls yet. They happen only after an admin approves an action.
            </p>
          ) : (
            <ol className="space-y-3">
              {calls.map((c) => (
                <li key={c.id} className="rounded-lg border p-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={c.ok ? "secondary" : "destructive"}>{c.ok ? "OK" : "Error"}</Badge>
                    <span className="font-mono">{c.method}</span>
                    {c.tool && <span className="font-mono">{c.tool}</span>}
                    <span className="text-xs text-muted-foreground">
                      {formatDateTimeIst(c.createdAt)}, {c.durationMs} ms
                    </span>
                  </div>
                  <details className="mt-2">
                    <summary className="cursor-pointer text-xs text-muted-foreground">
                      Request and response
                    </summary>
                    <pre className="mt-2 max-h-80 overflow-auto rounded-md bg-muted p-2 text-xs">
                      {JSON.stringify({ request: c.request, response: c.response }, null, 2)}
                    </pre>
                  </details>
                </li>
              ))}
            </ol>
          )}
        </TabsContent>

        <TabsContent value="audit" className="space-y-6">
          <section>
            <h3 className="mb-2 font-heading text-sm font-semibold">Approval decisions</h3>
            {approvals.length === 0 ? (
              <p className="text-sm text-muted-foreground">No decisions yet.</p>
            ) : (
              <ul className="space-y-1 text-sm">
                {approvals.map((a, i) => (
                  <li key={i}>
                    {a.action === "doc" ? "Doc entry" : "Email draft"}, version {a.version}:{" "}
                    <span className="font-medium">{a.decision}</span> on {formatDateTimeIst(a.decidedAt)}
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section>
            <h3 className="mb-2 font-heading text-sm font-semibold">LLM usage by agent</h3>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Agent</TableHead>
                  <TableHead>Model</TableHead>
                  <TableHead className="text-right">Calls</TableHead>
                  <TableHead className="text-right">Tokens</TableHead>
                  <TableHead className="text-right">Cost</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {usage.map((u) => (
                  <TableRow key={`${u.agentId}-${u.model}`}>
                    <TableCell>{u.agentId}</TableCell>
                    <TableCell className="font-mono text-xs">{u.model}</TableCell>
                    <TableCell className="text-right">{u.calls}</TableCell>
                    <TableCell className="text-right">
                      {formatNumber(u.inputTokens + u.outputTokens)}
                    </TableCell>
                    <TableCell className="text-right">${Number(u.costUsd ?? 0).toFixed(2)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </section>
          {collection && (
            <section className="text-sm">
              <h3 className="mb-2 font-heading text-sm font-semibold">Collection</h3>
              <p>
                Play Store: {collection.perSource.play_store.inserted} new · App Store:{" "}
                {collection.perSource.app_store.inserted} new
              </p>
              {Object.values(collection.perSource)
                .flatMap((s) => s.warnings)
                .map((w) => (
                  <p key={w} className="text-xs text-amber-700 dark:text-amber-300">
                    {w}
                  </p>
                ))}
            </section>
          )}
        </TabsContent>
      </Tabs>
    </>
  );
}
