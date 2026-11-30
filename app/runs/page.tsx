import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Panel, PageTitle } from "@/components/kit";
import { RunStatus } from "@/components/run-status";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTimeIst, formatNumber } from "@/lib/format";
import { listRuns } from "@/lib/queries/runs";
import type { RunStateName } from "@/lib/ui/status";

export const metadata: Metadata = { title: "Runs" };

export default function RunsPage() {
  return (
    <>
      <PageTitle
        title="Runs & workflows"
        description="Every weekly, manual and local test run: its status in plain words, the fee issue it found, and how many reviews it analyzed. Open a run to watch or replay its agents."
      />
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading runs…</p>}>
        <RunsTable />
      </Suspense>
    </>
  );
}

async function RunsTable() {
  await connection();
  const runs = await listRuns();
  if (runs.length === 0) {
    return <Panel className="p-10 text-center text-sm text-slate-600">No runs yet. Runs start every Monday at 09:00 IST, or when an admin clicks Run now.</Panel>;
  }
  return (
    <Panel className="overflow-hidden p-2">
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Started</TableHead>
          <TableHead>Trigger</TableHead>
          <TableHead className="min-w-72">Status</TableHead>
          <TableHead>Fee issue</TableHead>
          <TableHead className="text-right">Reviews</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {runs.map((r) => (
          <TableRow key={r.id}>
            <TableCell className="align-top">
              <Link href={`/runs/${r.id}`} className="font-medium underline underline-offset-4">
                {formatDateTimeIst(r.startedAt)}
              </Link>
            </TableCell>
            <TableCell className="align-top capitalize">{r.trigger === "cron" ? "Weekly" : r.trigger === "local" ? "Local test" : "Manual"}</TableCell>
            <TableCell className="whitespace-normal align-top">
              <RunStatus state={r.state as RunStateName} error={r.error} doc={r.proposals.doc} email={r.proposals.email} />
            </TableCell>
            <TableCell className="align-top">{r.feeName ?? "—"}</TableCell>
            <TableCell className="text-right align-top">{r.reviewCount ? formatNumber(r.reviewCount) : "—"}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
    </Panel>
  );
}
