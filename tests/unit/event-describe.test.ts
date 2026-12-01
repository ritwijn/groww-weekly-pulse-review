import { describe, expect, it } from "vitest";
import { describeEvent } from "@/components/workflow/event-describe";
import type { LiveEvent } from "@/components/workflow/graph-model";

const ev = (agentId: string, type: string, payload: Record<string, unknown>): LiveEvent => ({
  seq: 1,
  agentId,
  type,
  payload,
  createdAt: "2026-12-01T08:40:00.000Z",
});

describe("describeEvent", () => {
  it("names the model and tools when an agent starts", () => {
    const d = describeEvent(
      ev("theme-analyst", "agent.started", {
        model: "anthropic/claude-opus-5-5",
        effort: "high",
        tools: [{ name: "get_review_stats" }, { name: "sample_reviews" }],
      }),
    );
    expect(d.text).toBe(
      "Running on Claude Opus 5.5 at high effort, with 2 tools: get review stats, sample reviews.",
    );
  });

  it("describes a search and its matches without raw JSON", () => {
    expect(
      describeEvent(
        ev("fee-investigator", "tool.called", {
          tool: "search_reviews",
          input: { phrases: ["hidden charge"], max_rating: 3 },
        }),
      ).text,
    ).toBe("Searched reviews for “hidden charge”, rated 3★ or lower.");
    const r = describeEvent(
      ev("fee-investigator", "tool.result", {
        tool: "search_reviews",
        output: { matching: 24, reviews: [{ rating: 1, text: '<review id="R1">too many charges</review>' }] },
      }),
    );
    expect(r.text).toBe("Got 1 review out of 24 matching.");
    expect(r.reviews).toEqual([{ rating: 1, text: "too many charges" }]);
  });

  it("flags a draft over the word limit", () => {
    expect(
      describeEvent(
        ev("pulse-writer", "tool.result", { tool: "count_words", output: { words: 265, limit: 250 } }),
      ).text,
    ).toBe("265 words; the limit is 250. Over the limit, so it needs cutting.");
  });

  it("says a saved email draft was not sent", () => {
    expect(describeEvent(ev("mcp-executor", "mcp.call", { ok: true, tool: "create_email_draft" })).text).toBe(
      "Saved the email in Gmail drafts. It was not sent.",
    );
  });

  it("lists QA fixes", () => {
    const d = describeEvent(
      ev("qa-critic", "qa.revision_requested", { round: 1, fixes: ["explainer: cite two pages"] }),
    );
    expect(d.text).toBe("Round 1: sent the drafts back with 1 fix.");
    expect(d.items).toEqual(["explainer: cite two pages"]);
  });
});
