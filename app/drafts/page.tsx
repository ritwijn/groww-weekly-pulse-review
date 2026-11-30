import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { DraftCard } from "@/components/draft-card";
import { Panel, PageTitle, Pill } from "@/components/kit";
import { formatDateTimeIst } from "@/lib/format";
import { listDrafts } from "@/lib/queries/runs";

export const metadata: Metadata = { title: "Email Drafts" };

export default function DraftsPage() {
  return (
    <>
      <PageTitle
        eyebrow={<Pill tone="red" dot>No send capability exists</Pill>}
        title="Email drafts"
        description="Drafts created by the create_email_draft MCP tool after admin approval. Drafts only: nothing here is ever sent, and the app has no way to send email."
      />
      <Suspense fallback={<p className="text-sm text-slate-500">Loading drafts…</p>}>
        <Drafts />
      </Suspense>
    </>
  );
}

async function Drafts() {
  await connection();
  const drafts = await listDrafts();
  if (drafts.length === 0) {
    return (
      <Panel className="p-10 text-center">
        <p className="font-heading text-lg font-semibold">No drafts yet</p>
        <p className="mt-1 text-sm text-slate-600">A draft is created only after an admin approves a run&rsquo;s email action.</p>
      </Panel>
    );
  }
  const [latest, ...rest] = drafts;
  return (
    <div className="grid gap-6 xl:grid-cols-12">
      <div className="xl:col-span-8">
        <DraftCard draft={latest} />
      </div>
      <Panel className="h-fit p-5 xl:col-span-4">
        <h2 className="font-heading text-base font-semibold text-ink">All drafts</h2>
        <ul className="mt-3 divide-y divide-line">
          {[latest, ...rest].map((d) => (
            <li key={d.id} className="py-3">
              <Link href={`/drafts/${d.id}`} className="block text-sm font-medium text-ink hover:underline">
                {d.subject}
              </Link>
              <p className="mt-0.5 font-mono text-[11px] text-slate-500">{formatDateTimeIst(d.createdAt)} · draft, not sent</p>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
