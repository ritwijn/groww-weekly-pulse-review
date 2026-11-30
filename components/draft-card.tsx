import { Ban, Mail } from "lucide-react";
import Link from "next/link";
import { CopyButton } from "@/components/copy-button";
import { Markdown } from "@/components/markdown";
import { formatDateTimeIst } from "@/lib/format";

export interface DraftRow {
  id: string;
  runId: string | null;
  to: string[];
  subject: string;
  bodyMarkdown: string;
  externalUrl?: string | null;
  createdAt: Date;
}

export function supportSnippet(body: string): string | null {
  const start = body.indexOf("## Support Snippet");
  return start >= 0 ? body.slice(start).split("\n---")[0].trim() : null;
}

/** An email draft: headers and body. */
export function DraftCard({ draft, compact }: { draft: DraftRow; compact?: boolean }) {
  const snippet = supportSnippet(draft.bodyMarkdown);
  return (
    <article className="overflow-hidden rounded-[22px] bg-white ring-1 ring-black/[0.04] shadow-card">
      <div className="flex items-center justify-between gap-2 bg-red-50 px-5 py-3 ring-1 ring-inset ring-red-200">
        <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-red-700">
          <Ban className="size-4" aria-hidden /> Draft
        </p>
        <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-red-700 ring-1 ring-red-200">create_email_draft</span>
      </div>
      <div className="space-y-1.5 border-b border-line bg-indigo-50/50 px-5 py-4 text-sm">
        <p className="flex gap-3">
          <span className="w-16 shrink-0 text-xs font-semibold text-slate-500">To</span>
          <span className="font-mono text-xs text-ink">{draft.to.join(", ") || "—"}</span>
        </p>
        <p className="flex gap-3">
          <span className="w-16 shrink-0 text-xs font-semibold text-slate-500">Subject</span>
          <span className="font-semibold text-ink">{draft.subject}</span>
        </p>
        <p className="flex gap-3">
          <span className="w-16 shrink-0 text-xs font-semibold text-slate-500">Created</span>
          <span className="font-mono text-xs text-slate-600">{formatDateTimeIst(draft.createdAt)}</span>
        </p>
      </div>
      <div className={compact ? "max-h-[28rem] overflow-y-auto p-5" : "p-5"}>
        <Markdown>{draft.bodyMarkdown}</Markdown>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-5 py-3">
        <span className="flex items-center gap-2 text-xs text-slate-500">
          <Mail className="size-4" aria-hidden />
          {draft.runId ? (
            <Link href={`/runs/${draft.runId}`} className="text-agent-deep hover:underline">
              View run
            </Link>
          ) : null}
          {draft.externalUrl && (
            <a href={draft.externalUrl} target="_blank" rel="noreferrer" className="font-semibold text-agent-deep hover:underline">
              Open in Gmail ↗
            </a>
          )}
        </span>
        <span className="flex gap-2">
          {snippet && <CopyButton text={snippet} label="Copy support snippet" done="Support snippet copied" />}
          {compact && (
            <Link href={`/drafts/${draft.id}`} className="rounded-full bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-agent-deep ring-1 ring-indigo-100">
              Open draft
            </Link>
          )}
        </span>
      </div>
    </article>
  );
}
