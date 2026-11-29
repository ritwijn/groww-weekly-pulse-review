import { and, eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { ApprovalPanel } from "@/components/approval-panel";
import { Markdown } from "@/components/markdown";
import { EmptyState, PageHeader } from "@/components/page-header";
import { RunStatus } from "@/components/run-status";
import { isAdmin } from "@/lib/auth/session";
import { db, schema } from "@/lib/db";
import type { AppendToDocArgs, CreateEmailDraftArgs } from "@/lib/mcp/contracts";
import { latestProposals, TOOL_FOR_ACTION } from "@/lib/proposals";
import { getRun } from "@/lib/runs/lifecycle";
import { docConfirmation, emailConfirmation } from "@/lib/ui/confirm";
import type { RunStateName } from "@/lib/ui/status";

export const metadata: Metadata = { title: "Approve" };

export default function ApprovePage({ params }: PageProps<"/runs/[id]/approve">) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading approval…</p>}>
      <Approval params={params} />
    </Suspense>
  );
}

async function Approval({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const run = await getRun(db(), id);
  if (!run) notFound();
  const [proposals, admin] = await Promise.all([latestProposals(db(), id), isAdmin()]);

  const header = (
    <>
      <PageHeader
        title="Review & approve"
        description="Nothing is written to the Pulse Log or drafted until an admin approves that action. Each action is approved separately, and the approval is tied to the exact arguments shown."
        actions={
          <Link href={`/runs/${id}`} className="text-sm underline underline-offset-4">
            ← Back to run
          </Link>
        }
      />
      <RunStatus className="mb-6" state={run.state as RunStateName} error={run.error} doc={proposals.doc?.status} email={proposals.email?.status} />
    </>
  );

  if (!proposals.doc || !proposals.email) {
    return (
      <>
        {header}
        <EmptyState title="Nothing to approve yet">The Publisher prepares both actions once QA passes.</EmptyState>
      </>
    );
  }

  const docPayload = proposals.doc.payload as AppendToDocArgs;
  const emailPayload = proposals.email.payload as CreateEmailDraftArgs;
  const existing = await db()
    .select({ id: schema.docEntries.id })
    .from(schema.docEntries)
    .where(and(eq(schema.docEntries.weekOf, docPayload.date), eq(schema.docEntries.allowDuplicate, false)));
  const duplicateWeek = existing.length > 0 && proposals.doc.status === "pending";

  const toPanel = (p: NonNullable<typeof proposals.doc>) => ({
    id: p.id,
    version: p.version,
    status: p.status,
    sha256: p.payloadSha256,
    payload: p.payload as Record<string, unknown>,
    violations: (Array.isArray(p.validation) ? p.validation : []) as { message: string }[],
  });

  return (
    <>
      {header}
      <div className="grid gap-6 lg:grid-cols-2">
        <ApprovalPanel
          action="doc"
          tool={TOOL_FOR_ACTION.doc}
          proposal={toPanel(proposals.doc)}
          confirmation={docConfirmation(docPayload, { duplicate: duplicateWeek })}
          duplicateWeek={duplicateWeek}
          isAdmin={admin}
          preview={
            <div className="space-y-3">
              <Markdown>{docPayload.weekly_pulse}</Markdown>
              <div>
                <p className="text-sm font-medium">Fee issue: {docPayload.identified_fee_issue}</p>
                <ul className="mt-1 list-disc pl-5 text-sm">
                  {docPayload.explanation_bullets.map((b) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
                <p className="mt-1 text-xs text-muted-foreground">Sources: {docPayload.source_links.join(" · ")}</p>
              </div>
            </div>
          }
        />
        <ApprovalPanel
          action="email"
          tool={TOOL_FOR_ACTION.email}
          proposal={toPanel(proposals.email)}
          confirmation={emailConfirmation(emailPayload)}
          isAdmin={admin}
          preview={
            <div className="space-y-2 text-sm">
              <p>
                <span className="text-muted-foreground">To:</span> {emailPayload.to.join(", ")}
              </p>
              <p>
                <span className="text-muted-foreground">Subject:</span> {emailPayload.subject}
              </p>
              <Markdown className="border-t pt-2">{emailPayload.body_markdown}</Markdown>
            </div>
          }
        />
      </div>
    </>
  );
}
