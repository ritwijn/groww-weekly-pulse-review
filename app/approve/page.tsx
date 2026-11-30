import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Panel, PageTitle } from "@/components/kit";
import { latestRunAwaitingApproval } from "@/lib/queries/runs";

export const metadata: Metadata = { title: "Approval Gate" };

export default function ApprovalGateIndex() {
  return (
    <Suspense fallback={<p className="text-sm text-slate-500">Looking for pending approvals…</p>}>
      <FindPending />
    </Suspense>
  );
}

/** The Approval Gate nav item lands on the run that's waiting, or explains that nothing is. */
async function FindPending() {
  await connection();
  const run = await latestRunAwaitingApproval();
  if (run) redirect(`/runs/${run.id}/approve`);
  return (
    <>
      <PageTitle
        title="Approval Gate"
        description="Every MCP action waits here for an admin. Nothing is written to the Pulse Log or drafted until that action is approved."
      />
      <Panel className="p-10 text-center">
        <p className="font-heading text-lg font-semibold text-ink">Nothing is waiting for approval</p>
        <p className="mt-2 text-sm text-slate-600">
          The next run will pause here after QA passes. Past decisions are on each run&rsquo;s{" "}
          <Link href="/runs" className="font-medium text-agent-deep underline underline-offset-4">
            Audit tab
          </Link>
          .
        </p>
      </Panel>
    </>
  );
}
