import { CheckCircle2, ChevronDown, ExternalLink, FileText, Landmark, Mail, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { CopyButton, DownloadButton } from "@/components/copy-button";
import { DraftCard } from "@/components/draft-card";
import { Panel, PageTitle, Pill } from "@/components/kit";
import { Markdown } from "@/components/markdown";
import { formatDateTimeIst } from "@/lib/format";
import type { AppendToDocArgs } from "@/lib/mcp/contracts";
import { payloadSha256 } from "@/lib/mcp/contracts";
import { listDocEntries, listDrafts } from "@/lib/queries/runs";

export const metadata: Metadata = { title: "Pulse Log" };

type Entry = Omit<AppendToDocArgs, "run_id" | "allow_duplicate">;

function entryMarkdown(e: Entry): string {
  return [
    e.weekly_pulse,
    "",
    `### Fee issue: ${e.identified_fee_issue}`,
    ...e.explanation_bullets.map((b) => `- ${b}`),
    "",
    "Sources:",
    ...e.source_links.map((u) => `- ${u}`),
  ].join("\n");
}

export default function PulseLogPage() {
  return (
    <>
      <PageTitle
        eyebrow={<Pill tone="indigo" dot mono>MCP server · @modelcontextprotocol/server v2 (Streamable HTTP)</Pill>}
        title="Pulse Log"
        description="The document that the append_to_doc MCP tool writes to. Append-only: one entry per approved week, never edited or deleted."
        actions={
          <Link href="/drafts" className="inline-flex items-center gap-2 rounded-lg bg-indigo-50 px-3.5 py-2 text-sm font-semibold text-agent-deep ring-1 ring-indigo-100 hover:bg-indigo-100">
            <Mail className="size-4" aria-hidden /> View email drafts
          </Link>
        }
      />
      <Suspense fallback={<p className="text-sm text-slate-500">Loading entries…</p>}>
        <Entries />
      </Suspense>
    </>
  );
}

async function Entries() {
  await connection();
  const [entries, drafts] = await Promise.all([listDocEntries(), listDrafts()]);
  if (entries.length === 0) {
    return (
      <Panel className="p-10 text-center">
        <p className="font-heading text-lg font-semibold">Nothing is logged yet</p>
        <p className="mt-1 text-sm text-slate-600">The first entry appears after an admin approves a run&rsquo;s doc action on the approval gate.</p>
      </Panel>
    );
  }
  const [latest, ...archive] = entries;
  const e = latest.entry as Entry;
  const md = entryMarkdown(e);

  return (
    <div className="space-y-8">
      <div className="grid gap-6 xl:grid-cols-12">
        <Panel as="article" className="overflow-hidden xl:col-span-8" id={`week-${latest.weekOf}`}>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-indigo-50/50 px-6 py-3 font-mono text-[11px] text-slate-600">
            <span>
              Appended by MCP tool <span className="font-medium text-agent-deep">append_to_doc</span> on {formatDateTimeIst(latest.createdAt)}
            </span>
            <span className="flex items-center gap-1.5">
              hash <span className="rounded bg-white px-1.5 py-0.5 ring-1 ring-line">sha256:{payloadSha256(latest.entry).slice(0, 16)}</span>
              <CheckCircle2 className="size-4 text-emerald-deep" aria-hidden />
            </span>
          </div>
          <div className="space-y-6 p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="flex flex-wrap items-center gap-2">
                <Pill tone="emerald">APPROVED &amp; LOGGED</Pill>
                {latest.runId && (
                  <Link href={`/runs/${latest.runId}`} className="font-mono text-[11px] text-slate-500 hover:underline">
                    run #{latest.runId.slice(0, 8)}
                  </Link>
                )}
              </p>
              <span className="flex gap-2">
                <CopyButton text={md} label="Copy .md" done="Entry copied" />
                <DownloadButton text={md} filename={`pulse-log-${latest.weekOf}.md`} label="Export .md" />
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {e.top_themes.map((t) => (
                <span key={t} className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
                  {t}
                </span>
              ))}
            </div>
            <div className="[&_h1]:text-2xl [&_h1]:font-bold">
              <Markdown>{e.weekly_pulse}</Markdown>
            </div>

            <section className="rounded-2xl border border-line p-5">
              <h3 className="flex items-center gap-2 font-heading text-lg font-semibold text-ink">
                <Landmark className="size-5 text-emerald-deep" aria-hidden /> Fee explainer: {e.identified_fee_issue.split(":")[0]}
              </h3>
              <p className="mt-1 text-sm text-slate-600">{e.identified_fee_issue.split(":").slice(1).join(":").trim()}</p>
              <ul className="mt-4 grid gap-3 md:grid-cols-2">
                {e.explanation_bullets.map((b, i) => (
                  <li key={b} className="rounded-xl bg-indigo-50/50 p-4 ring-1 ring-indigo-100">
                    <span className="mb-1 block font-mono text-[11px] font-medium text-agent-deep">{String(i + 1).padStart(2, "0")}</span>
                    <p className="text-sm leading-relaxed text-slate-700">{b}</p>
                  </li>
                ))}
              </ul>
              <div className="mt-4 rounded-xl bg-slate-50 p-3 ring-1 ring-line">
                <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <ShieldCheck className="size-4 text-emerald-deep" aria-hidden /> Official sources
                </p>
                {e.source_links.map((u) => (
                  <a key={u} href={u} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 break-all font-mono text-xs text-agent-deep hover:underline">
                    {u} <ExternalLink className="size-3 shrink-0" aria-hidden />
                  </a>
                ))}
              </div>
            </section>
          </div>
        </Panel>

        <div className="space-y-4 xl:col-span-4">
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.06em] text-slate-600">
            <FileText className="size-4" aria-hidden /> Latest email draft
          </p>
          {drafts[0] ? <DraftCard draft={drafts[0]} compact /> : <Panel className="p-5 text-sm text-slate-500">No draft yet.</Panel>}
        </div>
      </div>

      {archive.length > 0 && (
        <section>
          <h2 className="mb-3 flex items-center justify-between font-heading text-lg font-semibold text-ink">
            Earlier entries <span className="font-mono text-xs font-normal text-slate-500">{archive.length} stored</span>
          </h2>
          <ul className="space-y-2">
            {archive.map((a) => {
              const ae = a.entry as Entry;
              return (
                <li key={a.id} id={`week-${a.weekOf}`}>
                  <details className="group rounded-2xl border border-line bg-white shadow-card">
                    <summary className="flex cursor-pointer list-none flex-wrap items-center gap-3 px-5 py-4 [&::-webkit-details-marker]:hidden">
                      <span className="rounded bg-indigo-50 px-2 py-0.5 font-mono text-xs font-medium text-agent-deep">Week of {a.weekOf}</span>
                      <span className="text-sm font-medium text-ink">{ae.top_themes[0]}</span>
                      <span className="text-sm text-slate-500">· Fee: {ae.identified_fee_issue.split(":")[0]}</span>
                      <ChevronDown className="ml-auto size-4 text-slate-400 transition group-open:rotate-180" aria-hidden />
                    </summary>
                    <div className="border-t border-line p-5">
                      <Markdown>{entryMarkdown(ae)}</Markdown>
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
