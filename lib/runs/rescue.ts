import { eq } from "drizzle-orm";
import { start } from "workflow/api";
import { loadArtifact } from "@/lib/analysis/run-data";
import type { Db } from "@/lib/db/client";
import { runs } from "@/lib/db/schema";
import { providerKeys } from "@/lib/env-core";
import { codeViolations } from "@/lib/pipeline/steps";
import { runServices } from "@/lib/runs/agent-context";
import { getRun } from "@/lib/runs/lifecycle";
import { approvalRun } from "@/workflows/weekly-run";

export class RescueNotAllowedError extends Error {}

/** Why a run can't be sent to approval, or null when it can. */
export async function rescueBlocker(db: Db, runId: string): Promise<string | null> {
  const run = await getRun(db, runId);
  if (!run) return "Run not found.";
  if (run.state !== "NEEDS_ATTENTION") return "Only runs that stopped for attention can be sent to approval.";
  const [pulse, explainer, insights] = await Promise.all([
    loadArtifact(db, runId, "pulse"),
    loadArtifact(db, runId, "explainer"),
    loadArtifact(db, runId, "insights"),
  ]);
  if (!pulse || !explainer || !insights) return "This run stopped before both drafts were written.";
  const active = await db.select({ id: runs.id }).from(runs).where(eq(runs.activeSlot, 1));
  if (active.length) return "Another run is in progress. Try again when it finishes.";
  const violations = await codeViolations(runServices(db, runId, providerKeys()));
  if (violations.length) return `The drafts still fail automatic checks: ${violations.map((v) => v.message).join("; ")}`;
  return null;
}

/**
 * Admin action: sends the drafts of a run that stopped at QA to approval, reusing all its work.
 * No analysis or writing is repeated; only the Publisher runs again.
 */
export async function sendToApproval(db: Db, runId: string): Promise<void> {
  const blocker = await rescueBlocker(db, runId);
  if (blocker) throw new RescueNotAllowedError(blocker);
  const s = runServices(db, runId, providerKeys());
  await s.emit("orchestrator", "warning", {
    message: "Sent to approval by the admin. All automatic checks pass; the QA Critic's last suggestions were not applied.",
  });
  const wf = await start(approvalRun, [runId]);
  await db.update(runs).set({ workflowRunId: wf.runId, error: null }).where(eq(runs.id, runId));
}
