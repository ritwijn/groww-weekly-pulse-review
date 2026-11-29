import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { Markdown } from "@/components/markdown";
import { PageHeader } from "@/components/page-header";
import { RunStatus } from "@/components/run-status";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LiveWorkflow } from "@/components/workflow/live-workflow";
import type { LiveEvent } from "@/components/workflow/graph-model";
import { db } from "@/lib/db";
import { readEvents } from "@/lib/events";
import { formatDateTimeIst, formatNumber } from "@/lib/format";
import { getRunDetail } from "@/lib/queries/runs";
import type { RunStateName } from "@/lib/ui/status";

export const metadata: Metadata = { title: "Run" };

const ACTIVE = new Set(["QUEUED", "COLLECTING", "ANALYZING", "WRITING", "REVIEWING", "PUBLISHING"]);

export default function RunPage({ params }: PageProps<"/runs/[id]">) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading run…</p>}>
      <RunDetail params={params} />
    </Suspense>
  );
}

async function RunDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const detail = await getRunDetail(id);
  if (!detail) notFound();
  const { run, insights, pulse, explainer, qa, usage, calls, proposals, approvals, reviewSet, collection } = detail;
  const events = (await readEvents(db(), id, 0)).map((e) => ({ ...e, createdAt: e.createdAt.toISOString() })) as LiveEvent[];
  const totalTokens = usage.reduce((t, u) => t + u.inputTokens + u.outputTokens, 0);
  const totalCost = usage.reduce((t, u) => t + Number(u.costUsd ?? 0), 0);

  return (
    <>
      <PageHeader
        title={`Run · ${formatDateTimeIst(run.startedAt)}`}
        description={`${run.trigger === "cron" ? "Weekly scheduled run" : "Manual run"}${
          reviewSet ? ` · ${formatNumber(reviewSet.reviewCount)} reviews in window, ${formatNumber(reviewSet.sampleSize)} classified${reviewSet.sampled ? " (sample)" : ""}` : ""
        } · ${formatNumber(totalTokens)} tokens · $${totalCost.toFixed(2)}`}
        actions={
          run.state === "AWAITING_APPROVAL" || proposals.doc || proposals.email ? (
            <Link href={`/runs/${id}/approve`} className={buttonVariants()}>
              {run.state === "AWAITING_APPROVAL" ? "Review & approve" : "Approval page"}
            </Link>
          ) : null
        }
      />
      <RunStatus
        className="mb-6"
        state={run.state as RunStateName}
        error={run.error}
        sampleSize={reviewSet?.sampleSize}
        doc={proposals.doc?.status}
        email={proposals.email?.status}
      />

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
          <LiveWorkflow runId={id} initialEvents={events} initialActive={ACTIVE.has(run.state)} />
        </TabsContent>

        <TabsContent value="insights" className="space-y-6">
          {!insights ? (
            <p className="text-sm text-muted-foreground">Insights appear once the analysis finishes.</p>
          ) : (
            <>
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
                        {insights.top_themes.includes(t.id) && <Badge className="ml-2">Top 3</Badge>}
                        <p className="text-xs text-muted-foreground">{t.description}</p>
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
              {insights.sampled && (
                <p className="text-xs text-muted-foreground">
                  Shares are estimates from a stratified sample of {formatNumber(insights.sample_size)} of {formatNumber(insights.review_count)} reviews.
                </p>
              )}
              <section>
                <h3 className="mb-2 font-heading text-sm font-semibold">Quotes (verified word for word)</h3>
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
                  <span className="font-medium">{insights.fee_issue.fee_name}</span> · mentioned in {formatNumber(insights.fee_issue.mention_count)} reviews
                </p>
                <p className="mt-1 text-sm text-muted-foreground">{insights.fee_issue.confusion_summary}</p>
              </section>
              <a className="text-sm underline underline-offset-4" href={`/api/reviews/export?set=run&runId=${id}`} download>
                Download the reviews this run analyzed (CSV, with themes)
              </a>
            </>
          )}
        </TabsContent>

        <TabsContent value="pulse">
          {pulse ? <Markdown>{pulse.markdown}</Markdown> : <p className="text-sm text-muted-foreground">Not written yet.</p>}
          {qa && (
            <p className="mt-4 text-xs text-muted-foreground">
              QA: {qa.status === "pass" ? "passed" : "revisions requested"}. {qa.notes}
            </p>
          )}
        </TabsContent>

        <TabsContent value="explainer">
          {explainer ? (
            <>
              <Markdown>{explainer.markdown}</Markdown>
              {explainer.fetched?.length ? (
                <p className="mt-4 text-xs text-muted-foreground">Pages fetched this run: {explainer.fetched.map((f) => f.url).join(", ")}</p>
              ) : null}
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Not written yet.</p>
          )}
        </TabsContent>

        <TabsContent value="mcp">
          {calls.length === 0 ? (
            <p className="text-sm text-muted-foreground">No MCP calls yet. They happen only after an admin approves an action.</p>
          ) : (
            <ol className="space-y-3">
              {calls.map((c) => (
                <li key={c.id} className="rounded-lg border p-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={c.ok ? "secondary" : "destructive"}>{c.ok ? "OK" : "Error"}</Badge>
                    <span className="font-mono">{c.method}</span>
                    {c.tool && <span className="font-mono">{c.tool}</span>}
                    <span className="text-xs text-muted-foreground">
                      {formatDateTimeIst(c.createdAt)} · {c.durationMs} ms
                    </span>
                  </div>
                  <details className="mt-2">
                    <summary className="cursor-pointer text-xs text-muted-foreground">Request and response</summary>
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
                    {formatDateTimeIst(a.decidedAt)} · {a.action === "doc" ? "Doc entry" : "Email draft"} v{a.version} ·{" "}
                    <span className="font-medium">{a.decision}</span> · <span className="font-mono text-xs">{a.sha.slice(0, 12)}…</span>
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
                    <TableCell className="text-right">{formatNumber(u.inputTokens + u.outputTokens)}</TableCell>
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
                Play Store: {collection.perSource.play_store.inserted} new · App Store: {collection.perSource.app_store.inserted} new
              </p>
              {Object.values(collection.perSource).flatMap((s) => s.warnings).map((w) => (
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
