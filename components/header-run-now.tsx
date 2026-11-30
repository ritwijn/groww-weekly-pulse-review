import { RunNowButton } from "@/components/run-now-button";
import { isAdmin } from "@/lib/auth/session";
import { latestRun } from "@/lib/queries/runs";

/** One Run now button: a real (billed) run for admins; for everyone else it plays the latest run. */
export async function HeaderRunNow({ large }: { large?: boolean } = {}) {
  const admin = await isAdmin();
  const last = admin ? await latestRun() : null;
  return <RunNowButton isAdmin={admin} compact={!large} lastCostUsd={last ? Number(last.costUsd) : undefined} />;
}
