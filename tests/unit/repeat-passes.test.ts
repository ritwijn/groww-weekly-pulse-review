import { describe, expect, it } from "vitest";
import { type LiveEvent, nodeStates, workingCaption } from "@/components/workflow/graph-model";

let seq = 0;
const ev = (agentId: string, type: string, payload: Record<string, unknown> = {}): LiveEvent => ({
  seq: ++seq,
  agentId,
  type,
  payload,
  createdAt: "2026-12-01T08:40:00.000Z",
});

describe("repeat passes", () => {
  const define = [
    ev("theme-analyst", "agent.started"),
    ev("theme-analyst", "agent.finished"),
    ev("theme-analyst", "agent.handoff", { to: "classifier" }),
  ];
  const batch = (n: number) => ev("classifier", "tool.result", { tool: "classify_batch", batch: n });

  it("labels a theme refinement and the second classification", () => {
    const refine = ev("theme-analyst", "agent.started");
    expect(nodeStates([...define, batch(1), refine])["theme-analyst"].detail).toBe("refining the themes");
    expect(nodeStates([...define, batch(1), refine]).classifier.status).toBe("done");
    const second = [
      ...define,
      batch(1),
      refine,
      ev("theme-analyst", "agent.finished"),
      ev("theme-analyst", "agent.handoff", { to: "classifier" }),
      batch(3),
    ];
    expect(nodeStates(second).classifier.detail).toBe("second pass, batch 3");
  });

  it("labels QA revision rounds", () => {
    const events = [
      ev("pulse-writer", "agent.started"),
      ev("pulse-writer", "agent.finished"),
      ev("qa-critic", "agent.started"),
      ev("qa-critic", "agent.finished"),
      ev("pulse-writer", "agent.started"),
    ];
    expect(nodeStates(events)["pulse-writer"].detail).toBe("revising, round 1");
    expect(
      nodeStates([...events, ev("pulse-writer", "agent.finished"), ev("qa-critic", "agent.started")])[
        "qa-critic"
      ].detail,
    ).toBe("check 2");
  });

  it("builds the caption from shared labels", () => {
    expect(workingCaption([{ label: "Classifier", detail: "batch 4" }])).toBe("Classifier is working");
    expect(workingCaption([{ label: "Classifier", detail: "second pass, batch 4" }])).toBe(
      "Classifier: second pass, batch 4",
    );
    expect(
      workingCaption([
        { label: "Pulse Writer", detail: "revising, round 1" },
        { label: "Explainer Writer", detail: "revising, round 1" },
      ]),
    ).toBe("Pulse Writer and Explainer Writer: revising, round 1");
  });
});
