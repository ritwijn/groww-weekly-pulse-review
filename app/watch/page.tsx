import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Panel } from "@/components/kit";
import { getDashboardRuns } from "@/lib/queries/dashboard";

export const metadata: Metadata = { title: "Watch a run" };

export default function WatchPage() {
  return (
    <Suspense fallback={<p className="text-sm text-slate-500">Finding the latest run…</p>}>
      <Watch />
    </Suspense>
  );
}

/**
 * "Watch a run" for visitors: replays the latest real run's recorded events at real pace.
 * Nothing new is executed and no AI calls are made, so it costs nothing.
 */
async function Watch() {
  await connection();
  const { withOutputs } = await getDashboardRuns();
  if (withOutputs) redirect(`/runs/${withOutputs}?replay=1`);
  return <Panel className="p-10 text-center text-sm text-slate-600">There&rsquo;s no completed run to replay yet.</Panel>;
}
