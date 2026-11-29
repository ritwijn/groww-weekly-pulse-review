import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { EmptyState, PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { formatDateTimeIst } from "@/lib/format";
import { listDrafts } from "@/lib/queries/runs";

export const metadata: Metadata = { title: "Email Drafts" };

export default function DraftsPage() {
  return (
    <>
      <PageHeader
        title="Email Drafts"
        description="Drafts created by the create_email_draft MCP tool. Drafts only: nothing here is ever sent, and the app has no way to send email."
      />
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading drafts…</p>}>
        <Drafts />
      </Suspense>
    </>
  );
}

async function Drafts() {
  await connection();
  const drafts = await listDrafts();
  if (drafts.length === 0) {
    return <EmptyState title="No drafts yet">A draft is created only after an admin approves it.</EmptyState>;
  }
  return (
    <ul className="divide-y rounded-xl border">
      {drafts.map((d) => (
        <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 p-4">
          <div>
            <Link href={`/drafts/${d.id}`} className="font-medium underline underline-offset-4">
              {d.subject}
            </Link>
            <p className="text-xs text-muted-foreground">
              To {d.to.join(", ")} · created {formatDateTimeIst(d.createdAt)}
            </p>
          </div>
          <Badge variant="outline">Draft, not sent</Badge>
        </li>
      ))}
    </ul>
  );
}
