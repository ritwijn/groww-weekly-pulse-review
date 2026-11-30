import { start } from "workflow/api";
import { appConfig } from "@/config/app";
import type { Db } from "@/lib/db/client";
import { runServices } from "@/lib/runs/agent-context";
import { assertKeysFor } from "@/lib/llm/models";
import { providerKeys } from "@/lib/env-core";
import { createRun, setRunState } from "@/lib/runs/lifecycle";
import { weeklyRun } from "@/workflows/weekly-run";

/** Creates a run row (claiming the single active slot) and starts the durable workflow. */
export async function startWeeklyRun(db: Db, trigger: "cron" | "manual"): Promise<string> {
  // Fail before creating anything if a configured LLM provider has no key [ADR-8].
  assertKeysFor([...Object.values(appConfig.agents), appConfig.classification], providerKeys());
  const runId = await createRun(db, trigger);
  try {
    const run = await start(weeklyRun, [runId]);
    const s = runServices(db, runId, providerKeys());
    await setRunState(db, s.emit, runId, "QUEUED", { workflowRunId: run.runId });
    return runId;
  } catch (error) {
    const s = runServices(db, runId, providerKeys());
    await setRunState(db, s.emit, runId, "FAILED", { error: `Could not start the workflow: ${error instanceof Error ? error.message : String(error)}` });
    throw error;
  }
}
