/**
 * The weekly run as a durable workflow (architecture §4). Orchestration only: every unit of
 * work is a step in ./steps. The run pauses at approval on one hook per action and resumes
 * when the approval route delivers a decision [AP-4, AP-7].
 */
import { createHook } from "workflow";
import * as S from "./steps";

export interface ApprovalDecision {
  proposalId: string;
  decision: "approved" | "rejected";
  sha256: string;
}

export const MAX_QA_ROUNDS = 2;
export const approvalToken = (runId: string, action: "doc" | "email") => `approval:${runId}:${action}`;

async function awaitAction(runId: string, action: "doc" | "email"): Promise<"executed" | "rejected"> {
  const hook = createHook<ApprovalDecision>({ token: approvalToken(runId, action) });
  for await (const decision of hook) {
    if (decision.decision === "rejected") return "rejected";
    const result = await S.execute(runId, decision.proposalId, decision.sha256);
    if (result.ok) return "executed";
    // A failed call leaves the proposal approved but not executed; the admin can retry from the UI.
  }
  return "rejected";
}

export async function weeklyRun(runId: string) {
  "use workflow";
  try {
    const nowIso = await S.collect(runId);
    await S.prepare(runId, nowIso);

    const themeBranch = async () => {
      await S.themeDefine(runId, "define");
      for (let pass = 0; pass < 2; pass++) {
        const batches = await S.batchCount(runId);
        for (let i = 0; i < batches; i++) await S.classify(runId, i);
        const { refine } = await S.themeStats(runId, nowIso);
        if (!refine || pass === 1) break;
        await S.themeDefine(runId, "refine");
      }
      await S.quotes(runId);
    };
    await Promise.all([themeBranch(), S.feeIssue(runId)]);
    await S.insights(runId, nowIso);

    await Promise.all([S.writePulse(runId, []), S.writeExplainer(runId, [])]);
    for (let round = 1; ; round++) {
      const verdict = await S.qa(runId, round);
      if (verdict.blocking.length) throw new Error(`${S.NEEDS_ATTENTION} ${verdict.blocking.join("; ")}`);
      if (verdict.status === "pass") break;
      if (round > MAX_QA_ROUNDS) {
        // Code checks are the hard gate; after the last round the critic's opinion is advisory.
        if (verdict.codeViolations.length) throw new Error(`${S.NEEDS_ATTENTION} Drafts still fail checks after ${MAX_QA_ROUNDS} revisions.`);
        await S.noteQaAdvisory(runId, [...verdict.pulse, ...verdict.explainer]);
        break;
      }
      await Promise.all([
        verdict.pulse.length ? S.writePulse(runId, verdict.pulse) : Promise.resolve(),
        verdict.explainer.length ? S.writeExplainer(runId, verdict.explainer) : Promise.resolve(),
      ]);
    }

    await S.publish(runId);
    const [doc, email] = await Promise.all([awaitAction(runId, "doc"), awaitAction(runId, "email")]);
    await S.setState(runId, "COMPLETED");
    return { doc, email };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const attention = message.indexOf(S.NEEDS_ATTENTION);
    if (attention >= 0) {
      await S.setState(runId, "NEEDS_ATTENTION", message.slice(attention + S.NEEDS_ATTENTION.length).trim());
      return { attention: true };
    }
    await S.setState(runId, "FAILED", message);
    throw error;
  }
}

/**
 * Sends a run that stopped at QA to approval without redoing any work: the Publisher proposes the
 * doc entry and email from the existing drafts, then the same approval hooks and MCP execution
 * as a normal run. Started only by an admin, and only when every automatic check passes.
 */
export async function approvalRun(runId: string) {
  "use workflow";
  try {
    await S.publish(runId);
    const [doc, email] = await Promise.all([awaitAction(runId, "doc"), awaitAction(runId, "email")]);
    await S.setState(runId, "COMPLETED");
    return { doc, email };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const attention = message.indexOf(S.NEEDS_ATTENTION);
    if (attention >= 0) {
      await S.setState(runId, "NEEDS_ATTENTION", message.slice(attention + S.NEEDS_ATTENTION.length).trim());
      return { attention: true };
    }
    await S.setState(runId, "FAILED", message);
    throw error;
  }
}
