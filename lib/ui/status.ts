/**
 * One mapping from run state + proposal statuses to plain language [UX-2], used by every page
 * so wording never drifts. The raw state is still shown in a tooltip for reviewers.
 */

export type RunStateName =
  | "QUEUED"
  | "COLLECTING"
  | "ANALYZING"
  | "WRITING"
  | "REVIEWING"
  | "PUBLISHING"
  | "AWAITING_APPROVAL"
  | "NEEDS_ATTENTION"
  | "COMPLETED"
  | "FAILED";

export type ProposalStatusName = "pending" | "approved" | "rejected" | "superseded" | "executed" | "failed";

export type Tone = "active" | "waiting" | "done" | "problem" | "neutral";

export interface RunDescription {
  headline: string;
  detail?: string;
  tone: Tone;
}

const actionWord = { doc: "Doc entry", email: "Email draft" } as const;

function proposalPhrase(action: "doc" | "email", status: ProposalStatusName | undefined): string {
  const name = actionWord[action];
  switch (status) {
    case "executed":
      return action === "doc" ? `${name} approved and logged` : `${name} approved and created (not sent)`;
    case "rejected":
      return `${name} rejected`;
    case "approved":
      return `${name} approved; the MCP call didn't go through yet`;
    case "failed":
      return `${name} could not be sent to MCP`;
    default:
      return `${name} waiting for approval`;
  }
}

export function describeRun(
  state: RunStateName,
  opts: {
    reviewCount?: number | null;
    sampleSize?: number | null;
    error?: string | null;
    doc?: ProposalStatusName;
    email?: ProposalStatusName;
    trigger?: "cron" | "manual" | "local";
  } = {},
): RunDescription {
  switch (state) {
    case "QUEUED":
      return { headline: "Starting…", tone: "active" };
    case "COLLECTING":
      return { headline: "Collecting new reviews from both stores…", tone: "active" };
    case "ANALYZING":
      return {
        headline: opts.sampleSize ? `Agents are analyzing ${opts.sampleSize.toLocaleString("en-IN")} reviews…` : "Agents are analyzing reviews…",
        tone: "active",
      };
    case "WRITING":
      return { headline: "Writing the weekly pulse and the fee explainer…", tone: "active" };
    case "REVIEWING":
      return { headline: "QA Critic is checking both drafts…", tone: "active" };
    case "PUBLISHING":
      return { headline: "Preparing the doc entry and email draft for approval…", tone: "active" };
    case "AWAITING_APPROVAL": {
      const decided = [opts.doc, opts.email].filter((s) => s && s !== "pending").length;
      if (decided === 0) return { headline: "Waiting for approval. Nothing has been logged or drafted yet.", tone: "waiting" };
      return {
        headline: `${proposalPhrase("doc", opts.doc)}. ${proposalPhrase("email", opts.email)}.`,
        tone: "waiting",
      };
    }
    case "NEEDS_ATTENTION":
      return { headline: `Needs attention: ${opts.error ?? "the run stopped before approval."}`, tone: "problem" };
    case "COMPLETED": {
      if (opts.trigger === "local" && !opts.doc && !opts.email) {
        return { headline: "Completed local analysis test. Publishing and approval only run via Run now or the weekly schedule.", tone: "neutral" };
      }
      const doc = opts.doc === "executed" ? "entry logged" : opts.doc === "rejected" ? "entry rejected" : "entry not logged";
      const email = opts.email === "executed" ? "draft created (not sent)" : opts.email === "rejected" ? "draft rejected" : "no draft";
      return { headline: `Completed. Doc ${doc}; email ${email}.`, tone: "done" };
    }
    case "FAILED":
      return { headline: "Failed. Earlier results are still shown below.", detail: opts.error ?? undefined, tone: "problem" };
  }
}

export const toneClass: Record<Tone, string> = {
  active: "bg-blue-50 text-blue-800 ring-blue-200 dark:bg-blue-950 dark:text-blue-200 dark:ring-blue-900",
  waiting: "bg-amber-50 text-amber-900 ring-amber-200 dark:bg-amber-950 dark:text-amber-200 dark:ring-amber-900",
  done: "bg-emerald-50 text-emerald-900 ring-emerald-200 dark:bg-emerald-950 dark:text-emerald-200 dark:ring-emerald-900",
  problem: "bg-red-50 text-red-900 ring-red-200 dark:bg-red-950 dark:text-red-200 dark:ring-red-900",
  neutral: "bg-muted text-foreground ring-border",
};
