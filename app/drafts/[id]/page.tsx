import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { DraftCard } from "@/components/draft-card";
import { getDraft } from "@/lib/queries/runs";

export const metadata: Metadata = { title: "Email draft" };

export default function DraftPage({ params }: PageProps<"/drafts/[id]">) {
  return (
    <Suspense fallback={<p className="text-sm text-slate-500">Loading draft…</p>}>
      <Draft params={params} />
    </Suspense>
  );
}

async function Draft({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const draft = await getDraft(id);
  if (!draft) notFound();
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <Link href="/drafts" className="text-sm font-medium text-agent-deep hover:underline">
        ← All drafts
      </Link>
      <DraftCard draft={draft} />
    </div>
  );
}
