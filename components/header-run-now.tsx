import { Film } from "lucide-react";
import Link from "next/link";
import { RunNowButton } from "@/components/run-now-button";
import { isAdmin } from "@/lib/auth/session";
import { latestRun } from "@/lib/queries/runs";

/**
 * Visitors get "Watch a run" (a free replay of the latest real run). Admins also get "Run now",
 * which starts a real, billed run after a confirmation that shows the last run's cost.
 */
export async function HeaderRunNow() {
  const admin = await isAdmin();
  const last = admin ? await latestRun() : null;
  return (
    <span className="flex items-center gap-2">
      <Link
        href="/watch"
        className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-agent-deep ring-1 ring-indigo-100 hover:bg-indigo-100"
      >
        <Film className="size-4" aria-hidden /> Watch a run
      </Link>
      {admin && <RunNowButton isAdmin compact lastCostUsd={last ? Number(last.costUsd) : undefined} />}
    </span>
  );
}
