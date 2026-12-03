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
    expect(describeRun("ANALYZING", { sampleSize: 1500 }).headline).toBe(
      "Agents are analyzing 1,500 reviews…",
    );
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
    expect(
      describeRun("NEEDS_ATTENTION", { error: "no fee issue had enough evidence this week." }).headline,
    ).toBe("Needs attention: no fee issue had enough evidence this week.");
    expect(describeRun("FAILED", { error: "boom" })).toMatchObject({ tone: "problem", detail: "boom" });
  });
});

describe("confirmation sentences", () => {
  it("names the week, recipients and subject, and subject", () => {
    expect(docConfirmation({ date: "2026-11-30" })).toBe(
      "Approve appending the Week of 2026-11-30 entry to the Pulse Log.",
    );
    expect(docConfirmation({ date: "2026-11-30" }, { duplicate: true })).toContain("second");
    expect(
      emailConfirmation({
        to: ["product-team@example.com", "support-team@example.com"],
        subject: emailSubject("2026-11-30"),
      }),
    ).toBe(
      'Approve creating an email draft to product-team@example.com, support-team@example.com with the subject "Weekly Product Pulse + Customer Clarification — Week of 2026-11-30".',
    );
  });
});

describe("payload fingerprints", () => {
  it("are independent of key order and ignore undefined", () => {
    expect(canonicalJson({ b: 1, a: [2, { d: 3, c: 4 }], u: undefined })).toBe(
      '{"a":[2,{"c":4,"d":3}],"b":1}',
    );
    expect(payloadSha256({ a: 1, b: 2 })).toBe(payloadSha256({ b: 2, a: 1 }));
    expect(payloadSha256({ a: 1 })).not.toBe(payloadSha256({ a: 2 }));
  });
});

describe("email body", () => {
  const insights = { run_date: "2026-11-30", fee_issue: { fee_name: "DP charges" } } as Insights;
  it("contains the pulse and a marked support snippet", () => {
    const args = buildEmailArgs(
      insights,
      "# Groww Weekly Product Pulse, Week of 2026-11-30\n\n**Top Themes**",
      "### Understanding DP charges\n- fact",
      "Intro line.",
      "00000000-0000-4000-8000-000000000000",
    );
    expect(args.subject).toBe(emailSubject("2026-11-30"));
    expect(args.body_markdown).toContain("## Weekly Product Pulse");
    expect(args.body_markdown).toContain("## Support Snippet: DP charges");
    expect(args.body_markdown).not.toContain("# Groww Weekly Product Pulse, Week of");
  });
});

describe("workflow graph states", async () => {
  const { nodeStates, replayDelays, linkInto } = await import("@/components/workflow/graph-model");
  const ev = (
    seq: number,
    agentId: string,
    type: string,
    payload: Record<string, unknown> = {},
    at = seq * 1000,
  ) => ({
    seq,
    agentId,
    type,
    payload,
    createdAt: new Date(1_700_000_000_000 + at).toISOString(),
  });

  it("marks the classifier done once the quote curator starts", () => {
    const s = nodeStates([
      ev(1, "theme-analyst", "agent.handoff", { to: "classifier" }),
      ev(2, "classifier", "tool.result", { batch: 1 }),
      ev(3, "quote-curator", "agent.started"),
    ]);
    expect(s.classifier.status).toBe("done");
    expect(s["quote-curator"].status).toBe("running");
  });

  it("only marks the human gate done when a decision exists", () => {
    expect(nodeStates([ev(1, "orchestrator", "run.state", { state: "COMPLETED" })]).admin.status).toBe(
      "idle",
    );
    expect(
      nodeStates([
        ev(1, "admin", "approval.decided", { action: "doc", decision: "approved" }),
        ev(2, "orchestrator", "run.state", { state: "COMPLETED" }),
      ]).admin.status,
    ).toBe("done");
  });

  it("compresses replay timing and caps long waits", () => {
    const d = replayDelays(
      [ev(1, "a", "x", {}, 0), ev(2, "a", "x", {}, 1_000), ev(3, "a", "x", {}, 600_000)],
      10_000,
    );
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
    expect(docDestinations({ weekOf: "2026-11-30", externalUrl: null }).map((d) => d.label)).toEqual([
      "Pulse Log",
    ]);
    const withGoogle = docDestinations({
      weekOf: "2026-11-30",
      externalUrl: "https://docs.google.com/document/d/x/edit",
    });
    expect(withGoogle.map((d) => [d.label, d.href])).toEqual([
      ["Pulse Log", "/pulse-log#week-2026-11-30"],
      ["Google Doc", "https://docs.google.com/document/d/x/edit"],
    ]);
    expect(
      draftDestinations({ id: "d1", subject: "S", externalUrl: "https://mail.google.com/x" }).map(
        (d) => d.label,
      ),
    ).toEqual(["Email draft", "Gmail"]);
    expect(draftDestinations(null)).toEqual([]);
  });
});

describe("review filter", async () => {
  const { reviewValue } = await import("@/lib/analysis/review-filter");
  const { reviewCounts } = await import("@/lib/ui/review-counts");
  it("drops short, emoji-padded and repetitive reviews", () => {
    for (const t of [
      "good",
      "nice app",
      "very useful app 👍",
      "easy to handle 😊",
      "bad bad bad bad bad",
      "super super super super super",
      "",
    ]) {
      expect(reviewValue(t)).toBe("short");
    }
  });
  it("drops generic praise with nothing specific, including Hinglish", () => {
    for (const t of [
      "Best Platform for Trading",
      "Good User Interface, Easy to use.",
      "a good app for beginners 👌",
      "This app is very good and very useful",
      "bahut accha app hai ye",
    ]) {
      expect(reviewValue(t)).toBe("generic");
    }
  });
  it("keeps reviews that say something specific", () => {
    for (const t of [
      "brokerage charges are too high per order",
      "app freezes during market hours and orders fail",
      "very good app but charts lag a lot",
      "ye loog charges bhout lete hai per order",
    ]) {
      expect(reviewValue(t)).toBe("analyze");
    }
  });
  it("says how many were analyzed and why the rest were excluded", () => {
    const c = reviewCounts({
      review_count: 10763,
      analyzed_count: 2915,
      excluded_count: 7848,
      excluded_short_count: 7402,
      excluded_generic_count: 446,
      excluded_avg_rating: 4.7,
      min_words: 4,
      sample_size: 2915,
      sampled: false,
    });
    expect(c.short).toBe("2,915 analyzed · 7,848 excluded");
    expect(c.long).toContain("Analyzed 2,915 of 10,763 reviews in the window.");
    expect(c.long).toContain("7,402 too short");
    expect(c.long).toContain("446 generic praise");
    expect(reviewCounts({ review_count: 10918, sample_size: 1500, sampled: true }).short).toBe(
      "1,500 sampled",
    );
  });
});

describe("review sieve", async () => {
  const { sieveGroups } = await import("@/components/review-sieve");
  const base = {
    run_date: "2026-12-07",
    window: { start: "2026-09-14", end: "2026-12-07", weeks: 12 },
    review_count: 10758,
    sample_size: 2912,
    sampled: false,
    themes: [
      { id: "T1", label: "App glitches", kind: "problem", count: 900, sharePct: 30.9 },
      { id: "T2", label: "Brokerage", kind: "problem", count: 600, sharePct: 20.6 },
      { id: "T0", label: "Other", kind: "other", count: 1412, sharePct: 48.5 },
    ],
    top_themes: [],
    quotes: [],
    fee_issue: { fee_name: "Brokerage", mention_count: 91 },
  };
  it("accounts for every review: themes, then the ones left out by reason", () => {
    const g = sieveGroups({
      ...base,
      analyzed_count: 2912,
      excluded_count: 7846,
      excluded_short_count: 7449,
      excluded_generic_count: 397,
      min_words: 4,
    } as never);
    expect(g.analyzed).toBe(2912);
    expect(g.themed.map((t) => [t.label, Math.round(t.count)])).toEqual([
      ["App glitches", 900],
      ["Brokerage", 600],
      ["Other", 1412],
    ]);
    expect(g.leftOut.map((t) => [t.label, t.count])).toEqual([
      ["Too short", 7449],
      ["Generic praise", 397],
    ]);
    const total = [...g.themed, ...g.leftOut].reduce((t, x) => t + x.count, 0);
    expect(Math.round(total)).toBe(10758);
  });
  it("scales sampled theme counts up and labels older runs plainly", () => {
    const g = sieveGroups({
      ...base,
      review_count: 10918,
      sample_size: 1500,
      sampled: true,
      themes: base.themes.map((t) => ({ ...t, count: t.count / 2 })),
    } as never);
    expect(g.leftOut).toEqual([expect.objectContaining({ label: "Not analyzed", count: 9418 })]);
    expect(g.themed[0].count).toBeCloseTo(450 * (1500 / 1456), 5);
  });
});

describe("approval fork", async () => {
  const { decisionsFrom } = await import("@/components/workflow/graph-model");
  const ev = (seq: number, payload: Record<string, unknown>) => ({
    seq,
    agentId: "admin",
    type: "approval.decided",
    payload,
    createdAt: new Date(1_700_000_000_000 + seq).toISOString(),
  });
  it("uses the latest decision per action, so a retry after a failed call counts once", () => {
    expect(
      decisionsFrom([
        ev(1, { action: "doc", decision: "approved" }),
        ev(2, { action: "email", decision: "rejected" }),
      ]),
    ).toEqual({ approved: ["doc"], rejected: ["email"] });
    expect(
      decisionsFrom([
        ev(1, { action: "doc", decision: "approved" }),
        ev(2, { action: "doc", decision: "approved" }),
      ]),
    ).toEqual({ approved: ["doc"], rejected: [] });
    expect(decisionsFrom([])).toEqual({ approved: [], rejected: [] });
  });
});

describe("Google Doc re-sync check", async () => {
  const { docEntryText, docHasEntry } = await import("@/lib/mcp/doc-text");
  const args = {
    date: "2026-12-01",
    top_themes: ["App lag"],
    weekly_pulse:
      "# Weekly pulse\n\nApp lag, bugs, login failures and order glitches lead this week.\n\nMore text.",
    identified_fee_issue: "DP charges",
    explanation_bullets: ["A flat fee per sell day"],
    source_links: ["https://groww.in/a", "https://groww.in/b"],
  };
  it("finds an entry the app wrote to the Doc", () => {
    expect(docHasEntry(`Pulse Log\n${docEntryText(args)}`, args)).toBe(true);
  });
  it("treats a cleared Doc as missing the entry", () => {
    expect(docHasEntry("", args)).toBe(false);
    expect(docHasEntry("\n", args)).toBe(false);
  });
  it("does not match a different week's entry", () => {
    expect(docHasEntry(docEntryText({ ...args, date: "2026-11-30" }), args)).toBe(false);
  });
});
