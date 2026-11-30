/**
 * Plain sequential driver for the analysis pipeline (prepare → … → QA). Used by the local
 * script and as the reference order for the durable workflow, which calls the same steps.
 */
import { ResumeLaterError } from "@/lib/agents/types";
import type { RunServices } from "@/lib/runs/agent-context";
import { setRunState } from "@/lib/runs/lifecycle";
import {
  blockingViolations,
  classifyBatchCount,
  NeedsAttentionError,
  stepAssembleInsights,
  stepClassifyBatch,
  stepFeeInvestigate,
  stepPrepareReviews,
  stepQa,
  stepQuotes,
  stepThemeDefine,
  stepThemeStats,
  stepWriteExplainer,
  stepWritePulse,
} from "./steps";

export const MAX_QA_ROUNDS = 2;

/** Retries a step after rate-limit waits; `sleep` is injectable so the workflow can use durable sleep. */
export async function withResume<T>(fn: () => Promise<T>, sleep: (ms: number) => Promise<void>, maxWaits = 30): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (error) {
      if (!(error instanceof ResumeLaterError) || i >= maxWaits) throw error;
      await sleep(error.waitMs + 1000);
    }
  }
}

export async function analyzeUntilQa(
  s: RunServices,
  now: Date,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
): Promise<"passed" | "needs_attention"> {
  const step = <T>(fn: () => Promise<T>) => withResume(fn, sleep);
  try {
    await setRunState(s.db, s.emit, s.runId, "ANALYZING");
    await step(() => stepPrepareReviews(s, now));

    const themeBranch = async () => {
      await step(() => stepThemeDefine(s, "define"));
      for (let pass = 0; pass < 2; pass++) {
        const batches = await classifyBatchCount(s);
        for (let i = 0; i < batches; i++) await step(() => stepClassifyBatch(s, i));
        const stats = await stepThemeStats(s, now);
        if (!stats.refine || pass === 1) break;
        await step(() => stepThemeDefine(s, "refine"));
      }
      await step(() => stepQuotes(s));
    };
    await Promise.all([themeBranch(), step(() => stepFeeInvestigate(s))]);
    await stepAssembleInsights(s, now);

    await setRunState(s.db, s.emit, s.runId, "WRITING");
    await Promise.all([step(() => stepWritePulse(s)), step(() => stepWriteExplainer(s))]);

    await setRunState(s.db, s.emit, s.runId, "REVIEWING");
    for (let round = 1; round <= MAX_QA_ROUNDS + 1; round++) {
      const verdict = await step(() => stepQa(s, round));
      const blocking = blockingViolations(verdict.violations);
      if (blocking.length) throw new NeedsAttentionError(blocking.map((v) => v.message).join("; "));
      if (verdict.status === "pass") return "passed";
      if (round > MAX_QA_ROUNDS) break;
      const forPulse = verdict.fixes.filter((f) => f.target === "pulse").map((f) => f.instruction);
      const forExplainer = verdict.fixes.filter((f) => f.target === "explainer").map((f) => f.instruction);
      await Promise.all([
        forPulse.length ? step(() => stepWritePulse(s, forPulse)) : Promise.resolve(),
        forExplainer.length ? step(() => stepWriteExplainer(s, forExplainer)) : Promise.resolve(),
      ]);
    }
    throw new NeedsAttentionError(`Drafts still fail checks after ${MAX_QA_ROUNDS} revisions.`);
  } catch (error) {
    if (error instanceof NeedsAttentionError) {
      await setRunState(s.db, s.emit, s.runId, "NEEDS_ATTENTION", { error: error.message });
      return "needs_attention";
    }
    throw error;
  }
}
