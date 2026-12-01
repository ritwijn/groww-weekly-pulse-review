/** Static description of the run graph (architecture §4.1) and how events map to node status. */

export type NodeKind = "Agent" | "Tool step" | "Human gate";
export type NodeStatus = "idle" | "running" | "waiting" | "done" | "failed";

export interface GraphNode {
  id: string;
  label: string;
  kind: NodeKind;
  column: number;
}

export const NODES: GraphNode[] = [
  { id: "collector", label: "Collector", kind: "Tool step", column: 0 },
  { id: "theme-analyst", label: "Theme Analyst", kind: "Agent", column: 1 },
  { id: "classifier", label: "Classifier", kind: "Tool step", column: 1 },
  { id: "fee-investigator", label: "Fee Investigator", kind: "Agent", column: 1 },
  { id: "quote-curator", label: "Quote Curator", kind: "Agent", column: 2 },
  { id: "pulse-writer", label: "Pulse Writer", kind: "Agent", column: 3 },
  { id: "explainer-writer", label: "Explainer Writer", kind: "Agent", column: 3 },
  { id: "qa-critic", label: "QA Critic", kind: "Agent", column: 4 },
  { id: "publisher", label: "Publisher", kind: "Agent", column: 5 },
  { id: "admin", label: "Admin approval", kind: "Human gate", column: 6 },
  { id: "mcp-executor", label: "MCP Executor", kind: "Tool step", column: 7 },
];

/** What the Collector gave this run, in plain numbers (from the run's stored results). */
export interface CollectorSummary {
  /** Reviews in the run's 12-week window: what the run actually worked on. */
  windowTotal: number;
  windowStart: string;
  windowEnd: string;
  /** Reviews added to the database by this run's fetch (the rest were collected on earlier days). */
  newCount: number;
  fetched: number;
  droppedInCleaning: number;
  analyzed?: number;
  tooShort?: number;
  generic?: number;
}

export interface LiveEvent {
  seq: number;
  agentId: string;
  type: string;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface NodeState {
  status: NodeStatus;
  detail?: string;
  tokens?: number;
  durationMs?: number;
  model?: string;
  promptVersion?: string;
}

/** Folds the event log into a status per node. Pure, so replay can call it on any prefix. */
export function nodeStates(events: LiveEvent[]): Record<string, NodeState> {
  const states: Record<string, NodeState> = Object.fromEntries(
    NODES.map((n) => [n.id, { status: "idle" as NodeStatus }]),
  );
  const set = (id: string, patch: Partial<NodeState>) => {
    states[id] = { ...(states[id] ?? { status: "idle" }), ...patch };
  };
  // Repeat passes (theme refinement, QA revision rounds) are labelled so a second run of a node reads as intended.
  const starts: Record<string, number> = {};
  let classifyPass = 0;
  const repeatLabel = (id: string, n: number): string | undefined => {
    if (n < 2) return undefined;
    if (id === "theme-analyst") return "refining the themes";
    if (id === "pulse-writer" || id === "explainer-writer") return `revising, round ${n - 1}`;
    if (id === "qa-critic") return `check ${n}`;
    return `pass ${n}`;
  };

  for (const e of events) {
    const p = e.payload;
    switch (e.type) {
      case "agent.started":
        starts[e.agentId] = (starts[e.agentId] ?? 0) + 1;
        set(e.agentId, {
          status: "running",
          model: p.model as string | undefined,
          promptVersion: p.promptVersion as string | undefined,
          detail: repeatLabel(e.agentId, starts[e.agentId]),
        });
        // Classification is finished once the Quote Curator (or a theme refinement) starts using it.
        if (
          (e.agentId === "quote-curator" || e.agentId === "theme-analyst") &&
          states.classifier.status === "running"
        )
          set("classifier", { status: "done", detail: undefined });
        break;
      case "agent.resumed":
        set(e.agentId, { status: "running", detail: "resumed after a rate-limit wait" });
        break;
      case "agent.thinking":
      case "tool.called":
      case "tool.result":
        if (states[e.agentId]?.status !== "done") set(e.agentId, { status: "running" });
        if (e.agentId === "classifier")
          set("classifier", {
            status: "running",
            detail: `${classifyPass > 1 ? "second pass, " : ""}batch ${p.batch ?? ""}`,
          });
        break;
      case "agent.finished": {
        const tokens = Number(p.inputTokens ?? 0) + Number(p.outputTokens ?? 0);
        // Once finished, the card shows totals again; repeat-pass wording only applies while it works.
        set(e.agentId, {
          status: "done",
          detail: undefined,
          tokens: tokens || states[e.agentId]?.tokens,
          durationMs: p.durationMs as number | undefined,
        });
        break;
      }
      case "agent.failed":
        set(e.agentId, { status: "failed", detail: String(p.reason ?? "") });
        break;
      case "warning":
        if (p.waitMs)
          set(e.agentId, {
            status: "waiting",
            detail: `rate limited, resuming in ${Math.ceil(Number(p.waitMs) / 1000)} s`,
          });
        break;
      case "agent.handoff":
        if (e.agentId === "theme-analyst") {
          classifyPass += 1;
          set("classifier", {
            status: "running",
            detail: classifyPass > 1 ? "second pass, with the refined themes" : undefined,
          });
        }
        break;
      case "qa.revision_requested":
        set("qa-critic", { status: "done", detail: "requested revisions" });
        break;
      case "approval.requested":
        set("admin", { status: "waiting", detail: "waiting for a decision" });
        break;
      case "approval.decided":
        set("admin", { status: "waiting", detail: `${p.action}: ${p.decision}` });
        break;
      case "mcp.call":
        set("mcp-executor", {
          status: p.ok ? "done" : "failed",
          detail: `${p.tool}${p.ok ? "" : ": failed"}`,
        });
        break;
      case "run.state": {
        const state = String(p.state);
        // The human gate is only "done" if a decision was actually recorded (local test runs never reach it).
        if (state === "COMPLETED" && events.some((x) => x.type === "approval.decided"))
          set("admin", { status: "done", detail: undefined });
        if (
          ["WRITING", "REVIEWING", "PUBLISHING", "AWAITING_APPROVAL", "COMPLETED"].includes(state) &&
          states.classifier.status === "running"
        ) {
          set("classifier", { status: "done", detail: undefined });
        }
        if (state === "ANALYZING" && states.collector.status !== "done") set("collector", { status: "done" });
        break;
      }
    }
  }
  return states;
}

export const AGENT_LABEL: Record<string, string> = Object.fromEntries([
  ...NODES.map((n) => [n.id, n.label]),
  ["orchestrator", "Orchestrator"],
]);

export type LinkState = "idle" | "flow" | "done" | "gate" | "failed" | "stopped";

/** Colour/animation of the connector leading into a node, from that node's status. */
export function linkInto(status: NodeStatus | undefined, isGate = false): LinkState {
  switch (status) {
    case "running":
      return "flow";
    case "waiting":
      return isGate ? "gate" : "flow";
    case "done":
      return "done";
    case "failed":
      return "failed";
    default:
      return "idle";
  }
}

/** Events that belong to one node (for the node detail drawer). */
export function eventsFor(nodeId: string, events: LiveEvent[]): LiveEvent[] {
  if (nodeId === "admin")
    return events.filter((e) => e.type === "approval.requested" || e.type === "approval.decided");
  if (nodeId === "mcp-executor")
    return events.filter((e) => e.type === "mcp.call" || e.agentId === "mcp-executor");
  return events.filter((e) => e.agentId === nodeId);
}

/**
 * Real-pace replay: the delay before each event mirrors the gap in the recording, compressed so a
 * whole run plays in about `targetMs` (long rate-limit waits are capped so they don't dominate).
 */
export function replayDelays(events: LiveEvent[], targetMs = 60_000): number[] {
  const gaps = events.map((e, i) =>
    i === 0 ? 0 : Math.max(0, new Date(e.createdAt).getTime() - new Date(events[i - 1].createdAt).getTime()),
  );
  const capped = gaps.map((g) => Math.min(g, 8_000));
  const total = capped.reduce((a, b) => a + b, 0) || 1;
  const scale = targetMs / total;
  return capped.map((g) => Math.max(25, Math.min(1_500, g * scale)));
}

/** The latest decision per action (doc, email), split into approved and rejected. */
export function decisionsFrom(events: LiveEvent[]): { approved: string[]; rejected: string[] } {
  const latest = new Map<string, string>();
  for (const e of events)
    if (e.type === "approval.decided" && e.payload.action)
      latest.set(String(e.payload.action), String(e.payload.decision));
  const pick = (d: string) => [...latest].filter(([, v]) => v === d).map(([k]) => k);
  return { approved: pick("approved"), rejected: pick("rejected") };
}

/** "Classifier: second pass, batch 12", "Pulse Writer and Explainer Writer: revising, round 1", or "X is working". */
export function workingCaption(nodes: { label: string; detail?: string }[]): string {
  const names = nodes.map((n) => n.label).join(" and ");
  const details = [...new Set(nodes.map((n) => n.detail))];
  const shared = details.length === 1 ? details[0] : undefined;
  if (shared && !/^batch \d+$/.test(shared)) return `${names}: ${shared}`;
  return `${names} ${nodes.length > 1 ? "are" : "is"} working`;
}
