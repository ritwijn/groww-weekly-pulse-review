import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Panel } from "@/components/kit";
import { getDashboardRuns } from "@/lib/queries/dashboard";

export const metadata: Metadata = { title: "Run" };

export default function RunPage() {
  return (
    <Suspense fallback={<p className="text-sm text-slate-500">Starting…</p>}>
      <PlayLatest />
    </Suspense>
  );
}

/**
 * Run now for visitors (no admin session): plays the latest stored run's recorded workflow at its
 * real pace. Nothing new is executed, so it costs nothing; real runs need the admin passcode.
 */
async function PlayLatest() {
  await connection();
  const { withOutputs } = await getDashboardRuns();
  if (withOutputs) redirect(`/runs/${withOutputs}?play=1`);
  return <Panel className="p-10 text-center text-sm text-slate-600">No run is available yet. The first one starts when an admin clicks Analyze reviews.</Panel>;
}
