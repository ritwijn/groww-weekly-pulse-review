import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { CopySnippetButton } from "@/components/copy-snippet-button";
import { Markdown } from "@/components/markdown";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { formatDateTimeIst } from "@/lib/format";
import { getDraft } from "@/lib/queries/runs";

export const metadata: Metadata = { title: "Email draft" };

export default function DraftPage({ params }: PageProps<"/drafts/[id]">) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading draft…</p>}>
      <Draft params={params} />
    </Suspense>
  );
}

async function Draft({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const draft = await getDraft(id);
  if (!draft) notFound();
  const snippetStart = draft.bodyMarkdown.indexOf("## Support Snippet");
  const snippet = snippetStart >= 0 ? draft.bodyMarkdown.slice(snippetStart).split("\n---")[0].trim() : null;

  return (
    <>
      <PageHeader
        title={draft.subject}
        actions={
          <Link href="/drafts" className="text-sm underline underline-offset-4">
            ← All drafts
          </Link>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        <Badge>Draft, not sent</Badge>
        <span className="text-muted-foreground">
          To {draft.to.join(", ")} · created {formatDateTimeIst(draft.createdAt)} via MCP
        </span>
        {draft.runId && (
          <Link href={`/runs/${draft.runId}`} className="underline underline-offset-4">
            view run and MCP call
          </Link>
        )}
      </div>
      {snippet && <CopySnippetButton text={snippet} />}
      <article className="mt-4 rounded-xl border p-5">
        <Markdown>{draft.bodyMarkdown}</Markdown>
      </article>
    </>
  );
}
