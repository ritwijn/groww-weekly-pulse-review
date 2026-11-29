"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { AGENT_LABEL, type GraphNode, type LiveEvent, NODES, type NodeState, nodeStates, type NodeStatus } from "./graph-model";

const POLL_MS = 1500;

const statusStyle: Record<NodeStatus, string> = {
  idle: "border-dashed border-border text-muted-foreground",
  running: "border-blue-500 ring-2 ring-blue-200 dark:ring-blue-900",
  waiting: "border-amber-500 ring-2 ring-amber-200 dark:ring-amber-900",
  done: "border-emerald-500",
  failed: "border-red-500 ring-2 ring-red-200 dark:ring-red-900",
};
const statusText: Record<NodeStatus, string> = { idle: "Idle", running: "Running", waiting: "Waiting", done: "Done", failed: "Failed" };
const kindVariant = { Agent: "default", "Tool step": "secondary", "Human gate": "outline" } as const;

/**
 * Live workflow view [AG-5, AG-6]: polls the run's event log while active and redraws the
 * agent graph and timeline; finished runs can be replayed step by step.
 */
export function LiveWorkflow({ runId, initialEvents, initialActive }: { runId: string; initialEvents: LiveEvent[]; initialActive: boolean }) {
  const [events, setEvents] = useState<LiveEvent[]>(initialEvents);
  const [active, setActive] = useState(initialActive);
  const [replayAt, setReplayAt] = useState<number | null>(null);
  const [speed, setSpeed] = useState(4);
  const lastSeq = useRef(initialEvents.at(-1)?.seq ?? 0);

  useEffect(() => {
    if (!active) return;
    let stopped = false;
    let delay = POLL_MS;
    const tick = async () => {
      try {
        const res = await fetch(`/api/runs/${runId}/events?after=${lastSeq.current}`, { cache: "no-store" });
        if (res.ok) {
          const data = (await res.json()) as { active: boolean; events: LiveEvent[] };
          if (data.events.length) {
            lastSeq.current = data.events.at(-1)!.seq;
            setEvents((prev) => [...prev, ...data.events]);
          }
          setActive(data.active);
          delay = POLL_MS;
          if (!data.active) return;
        } else delay = Math.min(delay * 2, 15_000);
      } catch {
        delay = Math.min(delay * 2, 15_000);
      }
      if (!stopped) setTimeout(tick, delay);
    };
    const t = setTimeout(tick, POLL_MS);
    return () => {
      stopped = true;
      clearTimeout(t);
    };
  }, [active, runId]);

  // Replay: advance one event every (1000 / speed) ms.
  useEffect(() => {
    if (replayAt === null || replayAt >= events.length) return;
    const t = setTimeout(() => setReplayAt((i) => (i === null ? null : i + 1)), 1000 / speed);
    return () => clearTimeout(t);
  }, [replayAt, speed, events.length]);

  const visible = replayAt === null ? events : events.slice(0, replayAt);
  const states = useMemo(() => nodeStates(visible), [visible]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {active ? "Live: updates every few seconds." : `${events.length} events recorded.`}
        </p>
        {!active && events.length > 0 && (
          <div className="flex items-center gap-2 text-sm">
            <Button size="sm" variant="outline" onClick={() => setReplayAt(replayAt === null || replayAt >= events.length ? 0 : null)}>
              {replayAt === null || replayAt >= events.length ? "Replay run" : "Show all"}
            </Button>
            <label className="flex items-center gap-1 text-xs text-muted-foreground">
              Speed
              <select
                value={speed}
                onChange={(e) => setSpeed(Number(e.target.value))}
                className="h-7 rounded-md border border-input bg-background px-1 text-xs"
              >
                {[1, 4, 16].map((s) => (
                  <option key={s} value={s}>
                    {s}×
                  </option>
                ))}
              </select>
            </label>
            {replayAt !== null && (
              <span className="text-xs text-muted-foreground">
                {Math.min(replayAt, events.length)} / {events.length}
              </span>
            )}
          </div>
        )}
      </div>

      <AgentGraph states={states} />
      <Timeline events={visible} />
    </div>
  );
}

function AgentGraph({ states }: { states: Record<string, NodeState> }) {
  const columns = Array.from({ length: 8 }, (_, c) => NODES.filter((n) => n.column === c));
  return (
    <section aria-label="Agent graph" className="overflow-x-auto rounded-xl border p-4">
      <ol className="flex min-w-max items-stretch gap-2">
        {columns.map((col, i) => (
          <li key={i} className="flex items-center gap-2">
            <div className="flex flex-col justify-center gap-2">
              {col.map((node) => (
                <AgentCard key={node.id} node={node} state={states[node.id]} />
              ))}
            </div>
            {i < columns.length - 1 && (
              <span aria-hidden="true" className="text-muted-foreground">
                →
              </span>
            )}
          </li>
        ))}
      </ol>
      <p className="mt-3 text-xs text-muted-foreground">
        Theme Analyst + Classifier run in parallel with the Fee Investigator; the two writers run in parallel.
      </p>
    </section>
  );
}

function AgentCard({ node, state }: { node: GraphNode; state?: NodeState }) {
  const s = state ?? { status: "idle" as NodeStatus };
  return (
    <div tabIndex={0} className={cn("w-40 rounded-lg border-2 bg-card p-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring", statusStyle[s.status])}>
      <div className="flex items-start justify-between gap-1">
        <span className="font-medium text-foreground">{node.label}</span>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-1">
        <Badge variant={kindVariant[node.kind]}>{node.kind}</Badge>
        <span className="font-medium">{statusText[s.status]}</span>
      </div>
      {s.detail && <p className="mt-1 line-clamp-2 text-muted-foreground">{s.detail}</p>}
      {(s.tokens || s.durationMs) && (
        <p className="mt-1 text-muted-foreground">
          {s.tokens ? `${s.tokens.toLocaleString("en-IN")} tokens` : ""}
          {s.tokens && s.durationMs ? " · " : ""}
          {s.durationMs ? `${Math.round(s.durationMs / 1000)} s` : ""}
        </p>
      )}
    </div>
  );
}

const typeLabel: Record<string, string> = {
  "run.state": "Run state",
  "agent.started": "Started",
  "agent.resumed": "Resumed",
  "agent.thinking": "Thinking",
  "tool.called": "Tool call",
  "tool.result": "Tool result",
  "agent.output": "Output",
  "agent.handoff": "Handoff",
  "agent.finished": "Finished",
  "agent.failed": "Failed",
  "qa.revision_requested": "Revision requested",
  "approval.requested": "Approval requested",
  "approval.decided": "Decision",
  "mcp.call": "MCP call",
  warning: "Warning",
};

function summary(e: LiveEvent): string {
  const p = e.payload;
  switch (e.type) {
    case "run.state":
      return String(p.state) + (p.error ? `: ${p.error}` : "");
    case "agent.started":
      return `${p.model ?? ""}${p.promptVersion ? ` · prompt ${p.promptVersion}` : ""}`;
    case "agent.thinking":
      return String(p.text ?? "");
    case "tool.called":
      return `${p.tool}(${JSON.stringify(p.input ?? {}).slice(0, 120)})`;
    case "tool.result":
      return p.error ? `${p.tool} → error: ${p.error}` : `${p.tool} → ${JSON.stringify(p.output ?? p).slice(0, 140)}`;
    case "agent.handoff":
      return `→ ${p.to}`;
    case "agent.finished":
      return `${p.steps ?? "?"} steps · ${Math.round(Number(p.durationMs ?? 0) / 1000)} s`;
    case "qa.revision_requested":
      return (p.fixes as string[] | undefined)?.join(" · ") ?? "";
    case "mcp.call":
      return `${p.tool} ${p.ok ? "succeeded" : `failed${p.error ? `: ${p.error}` : ""}`}`;
    case "approval.decided":
      return `${p.action}: ${p.decision}`;
    default:
      return p.message ? String(p.message) : p.reason ? String(p.reason) : "";
  }
}

function Timeline({ events }: { events: LiveEvent[] }) {
  if (events.length === 0) return <p className="text-sm text-muted-foreground">No events yet.</p>;
  return (
    <section aria-label="Timeline">
      <h3 className="mb-2 font-heading text-sm font-semibold">Timeline</h3>
      <ol className="divide-y rounded-xl border text-sm">
        {events.map((e) => (
          <li key={e.seq} className="px-3 py-2">
            <details>
              <summary className="flex cursor-pointer list-none items-baseline gap-2 [&::-webkit-details-marker]:hidden">
                <span className="w-10 shrink-0 font-mono text-xs text-muted-foreground">#{e.seq}</span>
                <span className="w-32 shrink-0 font-medium">{AGENT_LABEL[e.agentId] ?? e.agentId}</span>
                <span className="w-32 shrink-0 text-xs text-muted-foreground">{typeLabel[e.type] ?? e.type}</span>
                <span className={cn("line-clamp-2 min-w-0", e.type === "agent.failed" && "text-destructive")}>{summary(e)}</span>
              </summary>
              <pre className="mt-2 max-h-80 overflow-auto rounded-md bg-muted p-2 text-xs">{JSON.stringify(e.payload, null, 2)}</pre>
            </details>
          </li>
        ))}
      </ol>
    </section>
  );
}
