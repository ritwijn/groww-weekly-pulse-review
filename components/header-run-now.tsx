import { RunNowButton } from "@/components/run-now-button";
import { isAdmin } from "@/lib/auth/session";
import { getDashboardRuns } from "@/lib/queries/dashboard";
import { latestRun } from "@/lib/queries/runs";

/** One Run now button: a real (billed) run for admins; for everyone else it plays the latest run. */
export async function HeaderRunNow({ large }: { large?: boolean } = {}) {
  const admin = await isAdmin();
  if (admin) {
    const last = await latestRun();
    return (
      <RunNowButton
        isAdmin
        compact={!large}
        busy={last?.activeSlot === 1}
        lastCostUsd={last ? Number(last.costUsd) : undefined}
      />
    );
  }
  const { withOutputs } = await getDashboardRuns();
  return <RunNowButton isAdmin={false} compact={!large} playRunId={withOutputs ?? undefined} />;
}
