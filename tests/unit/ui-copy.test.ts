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
      "Waiting for approval.",
    );
  });

  it("describes a partial approval", () => {
    expect(describeRun("AWAITING_APPROVAL", { doc: "executed", email: "pending" }).headline).toBe(
      "Doc entry approved and logged. Email draft waiting for approval.",
    );
  });

  it("describes completion and problems", () => {
    expect(describeRun("COMPLETED", { doc: "executed", email: "executed" }).headline).toBe(
      "Completed. Doc entry logged; email draft created.",
    );
    expect(describeRun("NEEDS_ATTENTION", { error: "no fee issue had enough evidence this week." }).headline).toBe(
      "Needs attention: no fee issue had enough evidence this week.",
    );
    expect(describeRun("FAILED", { error: "boom" })).toMatchObject({ tone: "problem", detail: "boom" });
  });
});

describe("confirmation sentences", () => {
  it("names the week, recipients and subject, and subject", () => {
    expect(docConfirmation({ date: "2026-11-30" })).toBe("Approve appending the Week of 2026-11-30 entry to the Pulse Log.");
    expect(docConfirmation({ date: "2026-11-30" }, { duplicate: true })).toContain("second");
    expect(
      emailConfirmation({ to: ["product-team@example.com", "support-team@example.com"], subject: emailSubject("2026-11-30") }),
    ).toBe(
      'Approve creating an email draft to product-team@example.com, support-team@example.com with the subject "Weekly Product Pulse + Customer Clarification — Week of 2026-11-30".',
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
  it("contains the pulse and a marked support snippet", () => {
    const args = buildEmailArgs(insights, "# Groww Weekly Product Pulse, Week of 2026-11-30\n\n**Top Themes**", "### Understanding DP charges\n- fact", "Intro line.", "00000000-0000-4000-8000-000000000000");
    expect(args.subject).toBe(emailSubject("2026-11-30"));
    expect(args.body_markdown).toContain("## Weekly Product Pulse");
    expect(args.body_markdown).toContain("## Support Snippet: DP charges");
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

describe("MCP contract check on proposals", async () => {
  const { contractViolations } = await import("@/lib/proposals");
  const doc = {
    date: "2026-11-30",
    top_themes: ["A"],
    weekly_pulse: "pulse",
    identified_fee_issue: "Brokerage: users think charges are hidden.",
    explanation_bullets: ["fact"],
    source_links: ["https://groww.in/pricing", "https://groww.in/help/x"],
    run_id: "00000000-0000-4000-8000-000000000000",
  };
  it("passes a valid payload and accepts a long fee summary", () => {
    expect(contractViolations("doc", doc)).toEqual([]);
    expect(contractViolations("doc", { ...doc, identified_fee_issue: "x".repeat(259) })).toEqual([]);
  });
  it("blocks a payload the MCP server would reject", () => {
    const v = contractViolations("doc", { ...doc, identified_fee_issue: "x".repeat(601) });
    expect(v[0]).toMatchObject({ check: "mcp_contract" });
    expect(v[0].message).toContain("identified_fee_issue");
  });
});

describe("Google targets", async () => {
  const { docIdFrom, rfc2822 } = await import("@/lib/google/client");
  it("accepts a doc URL or a bare ID", () => {
    expect(docIdFrom("https://docs.google.com/document/d/abc_DEF-123/edit?tab=t.0")).toBe("abc_DEF-123");
    expect(docIdFrom(" abc123 ")).toBe("abc123");
  });
  it("builds a UTF-8 draft message with an encoded subject", () => {
    const msg = rfc2822(["a@example.com", "b@example.com"], "Pulse — Week of 2026-11-30", "Hi ₹");
    expect(msg).toContain("To: a@example.com, b@example.com");
    expect(msg).toMatch(/Subject: =\?UTF-8\?B\?.+\?=/);
    expect(msg.endsWith("Hi ₹")).toBe(true);
  });
});

describe("saved destinations", async () => {
  const { docDestinations, draftDestinations } = await import("@/components/saved-to");
  it("lists the in-app record, plus Google when it was written there", () => {
    expect(docDestinations({ weekOf: "2026-11-30", externalUrl: null }).map((d) => d.label)).toEqual(["Pulse Log"]);
    const withGoogle = docDestinations({ weekOf: "2026-11-30", externalUrl: "https://docs.google.com/document/d/x/edit" });
    expect(withGoogle.map((d) => [d.label, d.href])).toEqual([
      ["Pulse Log", "/pulse-log#week-2026-11-30"],
      ["Google Doc", "https://docs.google.com/document/d/x/edit"],
    ]);
    expect(draftDestinations({ id: "d1", subject: "S", externalUrl: "https://mail.google.com/x" }).map((d) => d.label)).toEqual(["Email draft", "Gmail"]);
    expect(draftDestinations(null)).toEqual([]);
  });
});

describe("short-review filter", async () => {
  const { wordCount, isAnalyzable } = await import("@/lib/analysis/run-data");
  const { reviewCounts } = await import("@/lib/ui/review-counts");
  it("analyzes reviews with 4+ words and leaves short ones out", () => {
    expect(wordCount("  good  ")).toBe(1);
    expect(wordCount("good app 👍")).toBe(3);
    expect(isAnalyzable("very good app 👍")).toBe(true);
    expect(isAnalyzable("nice app")).toBe(false);
    expect(isAnalyzable("")).toBe(false);
  });
  it("says how many were analyzed and how many were excluded", () => {
    const c = reviewCounts({ review_count: 10764, analyzed_count: 1782, excluded_count: 8982, excluded_avg_rating: 4.6, min_words: 4, sample_size: 1782, sampled: false });
    expect(c.short).toBe("1,782 analyzed · 8,982 short excluded");
    expect(c.long).toContain("Analyzed 1,782 reviews with 4+ words.");
    expect(c.long).toContain("8,982 shorter reviews");
    expect(c.long).toContain("avg 4.6★");
    expect(reviewCounts({ review_count: 10918, sample_size: 1500, sampled: true }).short).toBe("1,500 sampled");
  });
});
