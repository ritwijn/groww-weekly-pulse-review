import { and, eq } from "drizzle-orm";
import { Gavel, History, Lock, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { ApprovalPanel, type Guardrail } from "@/components/approval-panel";
import { Panel, Pill } from "@/components/kit";
import { Markdown } from "@/components/markdown";
import { RunStatus } from "@/components/run-status";
import { appConfig } from "@/config/app";
import { isAdmin } from "@/lib/auth/session";
import { containsPii } from "@/lib/collect/pii";
import { db, schema } from "@/lib/db";
import { formatDateTimeIst } from "@/lib/format";
import type { AppendToDocArgs, CreateEmailDraftArgs } from "@/lib/mcp/contracts";
import { latestProposals, TOOL_FOR_ACTION } from "@/lib/proposals";
import { getRunDetail } from "@/lib/queries/runs";
import { countWords } from "@/lib/render/markdown";
import { getRun } from "@/lib/runs/lifecycle";
import { docConfirmation, emailConfirmation } from "@/lib/ui/confirm";
import type { RunStateName } from "@/lib/ui/status";
import { hostAllowed } from "@/lib/validate/checks";

export const metadata: Metadata = { title: "Approval Gate" };

export default function ApprovePage({ params }: PageProps<"/runs/[id]/approve">) {
  return (
    <Suspense fallback={<p className="text-sm text-slate-500">Loading approval…</p>}>
      <Approval params={params} />
    </Suspense>
  );
}

async function Approval({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const run = await getRun(db(), id);
  if (!run) notFound();
  const [proposals, admin, detail] = await Promise.all([latestProposals(db(), id), isAdmin(), getRunDetail(id)]);

  const header = (
    <>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="grid size-11 place-items-center rounded-xl bg-gate text-amber-950">
            <ShieldCheck className="size-6" aria-hidden />
          </span>
          <div>
            <h1 className="flex flex-wrap items-center gap-2 font-heading text-[26px] font-bold tracking-tight text-ink">
              Human approval gate <Pill tone="amber">isolation enforced</Pill>
            </h1>
            <p className="mt-1 text-sm text-slate-600">No MCP tool call runs without explicit approval. Each action is approved separately, bound to the exact arguments shown.</p>
          </div>
        </div>
        <div className="flex flex-col items-end gap-2">
          <p className="flex flex-wrap items-center gap-2 rounded-lg bg-white px-3 py-1.5 font-mono text-[11px] text-slate-600 ring-1 ring-line">
            <Link href={`/runs/${id}`} className="text-agent-deep hover:underline">
              Run #{id.slice(0, 8)}
            </Link>
            · started {formatDateTimeIst(run.startedAt)} · Publisher agent
          </p>
          {admin ? (
            <Pill tone="emerald" dot>
              Admin mode active
            </Pill>
          ) : (
            <Pill tone="slate">
              <Lock className="size-3" aria-hidden /> Read-only: admin passcode required
            </Pill>
          )}
        </div>
      </div>
      <RunStatus className="mb-6" state={run.state as RunStateName} error={run.error} doc={proposals.doc?.status} email={proposals.email?.status} trigger={run.trigger} />
    </>
  );

  if (!proposals.doc || !proposals.email) {
    return (
      <>
        {header}
        <Panel className="p-10 text-center">
          <p className="font-heading text-lg font-semibold">Nothing to approve yet</p>
          <p className="mt-1 text-sm text-slate-600">The Publisher prepares both actions once QA passes.</p>
        </Panel>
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

  const words = countWords(docPayload.weekly_pulse);
  const allowed = docPayload.source_links.filter((u) => hostAllowed(u)).length;
  const docText = [docPayload.weekly_pulse, ...docPayload.explanation_bullets].join(" ");
  const docGuardrails: Guardrail[] = [
    { label: "Word count", value: `${words}/${appConfig.outputs.pulseMaxWords}`, ok: words <= appConfig.outputs.pulseMaxWords },
    { label: "Bullets", value: `${docPayload.explanation_bullets.length}/${appConfig.outputs.explainerMaxBullets}`, ok: docPayload.explanation_bullets.length <= appConfig.outputs.explainerMaxBullets },
    { label: "Domains", value: `${allowed}/${docPayload.source_links.length} allow-listed`, ok: allowed === docPayload.source_links.length },
    { label: "PII", value: containsPii(docText.replaceAll("[REDACTED]", "")) ? "detected" : "0 detected", ok: !containsPii(docText.replaceAll("[REDACTED]", "")) },
  ];
  const emailPii = containsPii(emailPayload.body_markdown.replaceAll("[REDACTED]", ""));
  const emailGuardrails: Guardrail[] = [
    { label: "Recipients", value: `${emailPayload.to.length} placeholder alias${emailPayload.to.length === 1 ? "" : "es"}`, ok: true },
    { label: "Send capability", value: "none", ok: true },
    { label: "PII", value: emailPii ? "detected" : "0 detected", ok: !emailPii },
  ];

  return (
    <>
      {header}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-indigo-50/70 p-4 ring-1 ring-indigo-100">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-amber-800 text-white">
            <Gavel className="size-5" aria-hidden />
          </span>
          <div>
            <p className="font-heading text-base font-semibold text-ink">Two staged MCP payloads awaiting sign-off</p>
            <p className="text-xs text-slate-600">Check each payload and its guardrails before approving. Approving runs that one MCP call; nothing else.</p>
          </div>
        </div>
      </div>

      <div className="space-y-8">
        <ApprovalPanel
          action="doc"
          index={1}
          tool={TOOL_FOR_ACTION.doc}
          target="In-app Pulse Log"
          proposal={toPanel(proposals.doc)}
          confirmation={docConfirmation(docPayload, { duplicate: duplicateWeek })}
          guardrails={docGuardrails}
          duplicateWeek={duplicateWeek}
          isAdmin={admin}
          preview={
            <div className="grid gap-4 lg:grid-cols-5">
              <div className="rounded-xl bg-slate-50 p-4 ring-1 ring-line lg:col-span-3">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">Pulse entry preview</p>
                <Markdown>{docPayload.weekly_pulse}</Markdown>
              </div>
              <div className="space-y-3 lg:col-span-2">
                <div className="rounded-xl bg-slate-50 p-4 ring-1 ring-line">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">Top themes</p>
                  <ul className="mt-1 list-disc pl-5 text-sm text-ink">
                    {docPayload.top_themes.map((t) => (
                      <li key={t}>{t}</li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-xl bg-slate-50 p-4 ring-1 ring-line">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">Identified fee issue</p>
                  <p className="mt-1 text-sm text-ink">{docPayload.identified_fee_issue}</p>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-slate-700">
                    {docPayload.explanation_bullets.map((b) => (
                      <li key={b}>{b}</li>
                    ))}
                  </ul>
                  <p className="mt-2 break-all font-mono text-[11px] text-agent-deep">{docPayload.source_links.join(" · ")}</p>
                </div>
              </div>
            </div>
          }
        />
        <ApprovalPanel
          action="email"
          index={2}
          tool={TOOL_FOR_ACTION.email}
          target="In-app Email Drafts (staging only)"
          proposal={toPanel(proposals.email)}
          confirmation={emailConfirmation(emailPayload)}
          guardrails={emailGuardrails}
          isAdmin={admin}
          notice={
            <div className="flex gap-3 rounded-xl bg-indigo-50 p-4 ring-1 ring-indigo-200">
              <ShieldCheck className="mt-0.5 size-5 shrink-0 text-agent-deep" aria-hidden />
              <div>
                <p className="text-sm font-semibold text-ink">Drafts only</p>
                <p className="text-sm text-slate-700">
                  The system has <span className="font-semibold underline">no email-sending capability</span>: no send tool, no mail provider, no
                  &ldquo;sent&rdquo; status. Approving saves a draft for someone to copy by hand.
                </p>
              </div>
            </div>
          }
          preview={
            <div className="space-y-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="w-20 text-xs font-semibold text-slate-500">Recipients</span>
                {emailPayload.to.map((t) => (
                  <span key={t} className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-xs text-slate-700">
                    {t}
                  </span>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="w-20 text-xs font-semibold text-slate-500">Subject</span>
                <span className="font-heading text-base font-semibold text-ink">{emailPayload.subject}</span>
              </div>
              <div className="rounded-xl bg-white p-4 ring-1 ring-line">
                <Markdown>{emailPayload.body_markdown}</Markdown>
              </div>
            </div>
          }
        />
      </div>

      <Panel className="mt-8 p-6">
        <h2 className="flex items-center gap-2 font-heading text-lg font-semibold text-ink">
          <History className="size-5 text-slate-500" aria-hidden /> Audit trail &amp; decision log
        </h2>
        <p className="mt-0.5 text-xs text-slate-500">Every decision on this run, with the payload fingerprint it was bound to.</p>
        {detail && detail.approvals.length > 0 ? (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line text-left text-[11px] uppercase tracking-[0.06em] text-slate-500">
                  <th className="py-2 pr-4 font-semibold">Time (IST)</th>
                  <th className="py-2 pr-4 font-semibold">MCP tool</th>
                  <th className="py-2 pr-4 font-semibold">Version</th>
                  <th className="py-2 pr-4 font-semibold">Decision</th>
                  <th className="py-2 font-semibold">Fingerprint</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {detail.approvals.map((a, i) => (
                  <tr key={i} className="h-12">
                    <td className="pr-4 font-mono text-xs">{formatDateTimeIst(a.decidedAt)}</td>
                    <td className="pr-4 font-mono text-xs">{TOOL_FOR_ACTION[a.action]}</td>
                    <td className="pr-4 font-mono text-xs">v{a.version}</td>
                    <td className="pr-4">
                      <Pill tone={a.decision === "approved" ? "emerald" : "red"} dot>
                        {a.decision.toUpperCase()}
                      </Pill>
                    </td>
                    <td className="font-mono text-xs text-slate-500">{a.sha.slice(0, 12)}…</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-4 text-sm text-slate-500">No decisions yet.</p>
        )}
      </Panel>
    </>
  );
}
