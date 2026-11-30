import { describe, expect, it } from "vitest";
import { canonicalJson, payloadSha256 } from "@/lib/mcp/contracts";
import { buildEmailArgs, emailSubject } from "@/lib/proposals";
import type { Insights } from "@/lib/schemas";
import { docConfirmation, emailConfirmation } from "@/lib/ui/confirm";
import { describeRun, type RunStateName } from "@/lib/ui/status";

describe("describeRun", () => {
  it.each<[RunStateName, string]>([
    ["COLLECTING", "Collecting new reviews from both stores…"],
    ["WRITING", "Writing the weekly pulse and the fee explainer…"],
    ["REVIEWING", "QA Critic is checking both drafts…"],
  ])("describes %s in plain words", (state, text) => {
    expect(describeRun(state).headline).toBe(text);
  });

  it("mentions the sample size while analyzing", () => {
    expect(describeRun("ANALYZING", { sampleSize: 1500 }).headline).toBe("Agents are analyzing 1,500 reviews…");
  });

  it("says nothing is logged while waiting with no decisions", () => {
    expect(describeRun("AWAITING_APPROVAL", { doc: "pending", email: "pending" }).headline).toBe(
      "Waiting for approval. Nothing has been logged or drafted yet.",
    );
  });

  it("describes a partial approval", () => {
    expect(describeRun("AWAITING_APPROVAL", { doc: "executed", email: "pending" }).headline).toBe(
      "Doc entry approved and logged. Email draft waiting for approval.",
    );
  });

  it("describes completion and problems", () => {
    expect(describeRun("COMPLETED", { doc: "executed", email: "executed" }).headline).toBe(
      "Completed. Doc entry logged; email draft created (not sent).",
    );
    expect(describeRun("NEEDS_ATTENTION", { error: "no fee issue had enough evidence this week." }).headline).toBe(
      "Needs attention: no fee issue had enough evidence this week.",
    );
    expect(describeRun("FAILED", { error: "boom" })).toMatchObject({ tone: "problem", detail: "boom" });
  });
});

describe("confirmation sentences", () => {
  it("names the week, recipients and subject, and says it won't be sent", () => {
    expect(docConfirmation({ date: "2026-11-30" })).toBe("Approve appending the Week of 2026-11-30 entry to the Pulse Log.");
    expect(docConfirmation({ date: "2026-11-30" }, { duplicate: true })).toContain("second");
    expect(
      emailConfirmation({ to: ["product-team@example.com", "support-team@example.com"], subject: emailSubject("2026-11-30") }),
    ).toBe(
      'Approve creating an email draft to product-team@example.com, support-team@example.com with the subject "Weekly Product Pulse + Customer Clarification — Week of 2026-11-30". It will not be sent.',
    );
  });
});

describe("payload fingerprints", () => {
  it("are independent of key order and ignore undefined", () => {
    expect(canonicalJson({ b: 1, a: [2, { d: 3, c: 4 }], u: undefined })).toBe('{"a":[2,{"c":4,"d":3}],"b":1}');
    expect(payloadSha256({ a: 1, b: 2 })).toBe(payloadSha256({ b: 2, a: 1 }));
    expect(payloadSha256({ a: 1 })).not.toBe(payloadSha256({ a: 2 }));
  });
});

describe("email body", () => {
  const insights = { run_date: "2026-11-30", fee_issue: { fee_name: "DP charges" } } as Insights;
  it("contains the pulse, a marked support snippet, and a not-sent note", () => {
    const args = buildEmailArgs(insights, "# Groww Weekly Product Pulse, Week of 2026-11-30\n\n**Top Themes**", "### Understanding DP charges\n- fact", "Intro line.", "00000000-0000-4000-8000-000000000000");
    expect(args.subject).toBe(emailSubject("2026-11-30"));
    expect(args.body_markdown).toContain("## Weekly Product Pulse");
    expect(args.body_markdown).toContain("## Support Snippet: DP charges");
    expect(args.body_markdown).toContain("It has not been sent.");
    expect(args.body_markdown).not.toContain("# Groww Weekly Product Pulse, Week of");
  });
});

describe("workflow graph states", async () => {
  const { nodeStates, replayDelays, linkInto } = await import("@/components/workflow/graph-model");
  const ev = (seq: number, agentId: string, type: string, payload: Record<string, unknown> = {}, at = seq * 1000) => ({
    seq,
    agentId,
    type,
    payload,
    createdAt: new Date(1_700_000_000_000 + at).toISOString(),
  });

  it("marks the classifier done once the quote curator starts", () => {
    const s = nodeStates([ev(1, "theme-analyst", "agent.handoff", { to: "classifier" }), ev(2, "classifier", "tool.result", { batch: 1 }), ev(3, "quote-curator", "agent.started")]);
    expect(s.classifier.status).toBe("done");
    expect(s["quote-curator"].status).toBe("running");
  });

  it("only marks the human gate done when a decision exists", () => {
    expect(nodeStates([ev(1, "orchestrator", "run.state", { state: "COMPLETED" })]).admin.status).toBe("idle");
    expect(
      nodeStates([ev(1, "admin", "approval.decided", { action: "doc", decision: "approved" }), ev(2, "orchestrator", "run.state", { state: "COMPLETED" })]).admin.status,
    ).toBe("done");
  });

  it("compresses replay timing and caps long waits", () => {
    const d = replayDelays([ev(1, "a", "x", {}, 0), ev(2, "a", "x", {}, 1_000), ev(3, "a", "x", {}, 600_000)], 10_000);
    expect(d[0]).toBe(25);
    expect(d[2]).toBeLessThanOrEqual(1_500);
    expect(linkInto("running")).toBe("flow");
    expect(linkInto("waiting", true)).toBe("gate");
  });
});
