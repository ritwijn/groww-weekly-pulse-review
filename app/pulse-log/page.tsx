import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Markdown } from "@/components/markdown";
import { EmptyState, PageHeader } from "@/components/page-header";
import { formatDateTimeIst } from "@/lib/format";
import type { AppendToDocArgs } from "@/lib/mcp/contracts";
import { listDocEntries } from "@/lib/queries/runs";

export const metadata: Metadata = { title: "Pulse Log" };

export default function PulseLogPage() {
  return (
    <>
      <PageHeader
        title="Pulse Log"
        description="The doc that the append_to_doc MCP tool writes to. One entry per approved week; entries are never edited or deleted."
      />
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading entries…</p>}>
        <Entries />
      </Suspense>
    </>
  );
}

async function Entries() {
  await connection();
  const entries = await listDocEntries();
  if (entries.length === 0) {
    return <EmptyState title="Nothing is logged yet">The first entry appears after an admin approves a run.</EmptyState>;
  }
  return (
    <ol className="space-y-8">
      {entries.map((e) => {
        const entry = e.entry as Omit<AppendToDocArgs, "run_id" | "allow_duplicate">;
        return (
          <li key={e.id} id={`week-${e.weekOf}`} className="scroll-mt-20 rounded-xl border p-5">
            <header className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-heading text-lg font-semibold">Week of {e.weekOf}</h2>
              <p className="text-xs text-muted-foreground">
                Appended {formatDateTimeIst(e.createdAt)} via MCP
                {e.runId && (
                  <>
                    {" · "}
                    <Link href={`/runs/${e.runId}`} className="underline underline-offset-4">
                      view run
                    </Link>
                  </>
                )}
              </p>
            </header>
            <p className="mb-3 text-sm">
              <span className="text-muted-foreground">Top themes:</span> {entry.top_themes.join(" · ")}
            </p>
            <Markdown>{entry.weekly_pulse}</Markdown>
            <div className="mt-4 border-t pt-4">
              <p className="text-sm font-medium">Fee issue: {entry.identified_fee_issue}</p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
                {entry.explanation_bullets.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-muted-foreground">
                Sources:{" "}
                {entry.source_links.map((u, i) => (
                  <span key={u}>
                    {i > 0 && " · "}
                    <a href={u} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
                      {u}
                    </a>
                  </span>
                ))}
              </p>
            </div>
            <details className="mt-4">
              <summary className="cursor-pointer text-xs text-muted-foreground">Raw entry (JSON)</summary>
              <pre className="mt-2 max-h-80 overflow-auto rounded-md bg-muted p-2 text-xs">{JSON.stringify(e.entry, null, 2)}</pre>
            </details>
          </li>
        );
      })}
    </ol>
  );
}
