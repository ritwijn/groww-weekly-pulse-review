"use client";

import { ArrowDown, Gavel, GitFork, Pause, Play } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { AGENT_LABEL, type LiveEvent, NODES, type NodeState, nodeStates, type NodeStatus } from "./graph-model";

const POLL_MS = 1500;

const statusPill: Record<NodeStatus, { text: string; cls: string }> = {
  idle: { text: "Not started", cls: "bg-slate-100 text-slate-500 ring-slate-200" },
  running: { text: "Running", cls: "bg-indigo-50 text-indigo-700 ring-indigo-200" },
  waiting: { text: "Waiting", cls: "bg-amber-50 text-amber-800 ring-amber-200" },
  done: { text: "Done", cls: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  failed: { text: "Failed", cls: "bg-red-50 text-red-700 ring-red-200" },
};
const cardBorder: Record<NodeStatus, string> = {
  idle: "border-dashed border-slate-200 bg-white/60",
  running: "border-agent shadow-raised",
  waiting: "border-gate shadow-raised",
  done: "border-line",
  failed: "border-red-400",
};

/**
 * Live workflow view [AG-5, AG-6]: polls the run's event log while active and redraws the agent
 * topology and timeline; finished runs can be replayed step by step.
 */
export function LiveWorkflow({ runId, initialEvents, initialActive, approveHref }: { runId: string; initialEvents: LiveEvent[]; initialActive: boolean; approveHref?: string }) {
  const [events, setEvents] = useState<LiveEvent[]>(initialEvents);
  const [active, setActive] = useState(initialActive);
  const [replayAt, setReplayAt] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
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

  // Playback stops by itself at the end: "playing" only counts while there are events left.
  const isPlaying = playing && replayAt !== null && replayAt < events.length;
  useEffect(() => {
    if (!isPlaying) return;
    const t = setTimeout(() => setReplayAt((i) => (i === null ? null : i + 1)), 1000 / speed);
    return () => clearTimeout(t);
  }, [isPlaying, replayAt, speed]);

  const position = replayAt ?? events.length;
  const visible = events.slice(0, position);
  const states = useMemo(() => nodeStates(visible), [visible]);
  const models = useMemo(() => {
    const m: Record<string, string> = {};
    for (const e of events) if (e.type === "agent.started" && e.payload.model) m[e.agentId] = String(e.payload.model).split("/").pop()!;
    return m;
  }, [events]);

  const togglePlay = () => {
    if (isPlaying) return setPlaying(false);
    if (replayAt === null || replayAt >= events.length) setReplayAt(0);
    setPlaying(true);
  };

  return (
    <div className="space-y-6">
      {/* Replay bar */}
      <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-line bg-white p-4 shadow-card">
        <button
          type="button"
          onClick={togglePlay}
          disabled={active || events.length === 0}
          aria-label={isPlaying ? "Pause replay" : "Replay run"}
          className="grid size-11 place-items-center rounded-xl bg-emerald-brand text-ink shadow-sm transition hover:shadow-[0_0_0_3px_rgba(0,208,156,0.2)] disabled:opacity-40"
        >
          {isPlaying ? <Pause className="size-5" aria-hidden /> : <Play className="size-5" aria-hidden />}
        </button>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold ring-1 ring-line">
          <span aria-hidden className={cn("size-2 rounded-full", active ? "bg-red-500 animate-pulse-dot" : "bg-slate-400")} />
          {active ? "LIVE" : replayAt !== null ? "REPLAY" : "RECORDED"}
        </span>
        <span className="font-mono text-sm text-ink" aria-live="polite">
          {position} / {events.length} events
        </span>
        <input
          type="range"
          min={0}
          max={events.length}
          value={position}
          disabled={active}
          onChange={(e) => {
            setPlaying(false);
            setReplayAt(Number(e.target.value));
          }}
          aria-label="Replay position"
          className="h-1.5 min-w-40 flex-1 cursor-pointer accent-[#00b386] disabled:cursor-default"
        />
        <div className="flex rounded-lg bg-slate-100 p-0.5 text-xs" role="group" aria-label="Replay speed">
          {[1, 4, 16].map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSpeed(s)}
              aria-pressed={speed === s}
              className={cn("rounded-md px-2.5 py-1 font-semibold", speed === s ? "bg-white text-ink shadow-sm" : "text-slate-500")}
            >
              {s}×
            </button>
          ))}
        </div>
      </div>

      <Topology states={states} models={models} approveHref={approveHref} />
      <Timeline events={visible} />
    </div>
  );
}

function NodeCard({ id, states, models, className }: { id: string; states: Record<string, NodeState>; models: Record<string, string>; className?: string }) {
  const node = NODES.find((n) => n.id === id)!;
  const s = states[id] ?? { status: "idle" as NodeStatus };
  const pill = statusPill[s.status];
  return (
    <div tabIndex={0} className={cn("rounded-xl border-2 bg-white p-3.5 outline-none transition focus-visible:ring-2 focus-visible:ring-ring", cardBorder[s.status], className)}>
      <div className="flex items-start justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-semibold text-ink">
          <span
            aria-hidden
            className={cn(
              "size-2 rounded-full",
              node.kind === "Agent" ? "bg-agent" : node.kind === "Human gate" ? "bg-gate" : "bg-emerald-brand",
              s.status === "running" && "animate-pulse-dot",
            )}
          />
          {node.label}
        </p>
        <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset", pill.cls)}>{pill.text}</span>
      </div>
      <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
        <span>{node.kind}</span>
        {models[id] && <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">{models[id]}</span>}
      </p>
      {s.detail && <p className="mt-1.5 line-clamp-2 text-xs text-slate-600">{s.detail}</p>}
      {(s.tokens || s.durationMs) && (
        <p className="mt-1.5 font-mono text-[10px] text-slate-500">
          {s.tokens ? `${s.tokens.toLocaleString("en-IN")} tokens` : ""}
          {s.tokens && s.durationMs ? " · " : ""}
          {s.durationMs ? `${Math.round(s.durationMs / 1000)} s` : ""}
        </p>
      )}
    </div>
  );
}

const Down = () => (
  <div className="flex justify-center py-1 text-slate-300" aria-hidden>
    <ArrowDown className="size-4" />
  </div>
);

function Topology({ states, models, approveHref }: { states: Record<string, NodeState>; models: Record<string, string>; approveHref?: string }) {
  const gate = states.admin ?? { status: "idle" as NodeStatus };
  return (
    <section aria-label="Agent graph" className="rounded-2xl border border-line bg-white p-6 shadow-card">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 font-heading text-lg font-semibold text-ink">
            <GitFork className="size-5 text-emerald-deep" aria-hidden /> Agent state machine &amp; parallel branches
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">Focus a node to read its state. Counts and checks are code; agents choose their own tool calls.</p>
        </div>
        <div className="flex flex-wrap gap-3 text-[11px] text-slate-600">
          <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-emerald-brand" aria-hidden />Tool step</span>
          <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-agent" aria-hidden />AI agent</span>
          <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-gate" aria-hidden />Human gate</span>
        </div>
      </div>

      <div className="mx-auto max-w-md">
        <NodeCard id="collector" states={states} models={models} />
      </div>
      <Down />
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-line">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-agent-deep">Track A · themes &amp; pulse</p>
          <NodeCard id="theme-analyst" states={states} models={models} />
          <Down />
          <NodeCard id="classifier" states={states} models={models} />
          <Down />
          <NodeCard id="quote-curator" states={states} models={models} />
          <Down />
          <NodeCard id="pulse-writer" states={states} models={models} />
        </div>
        <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-line">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-gate-deep">Track B · fee clarifier</p>
          <NodeCard id="fee-investigator" states={states} models={models} />
          <Down />
          <NodeCard id="explainer-writer" states={states} models={models} />
        </div>
      </div>
      <Down />
      <div className="mx-auto max-w-lg space-y-0">
        <NodeCard id="qa-critic" states={states} models={models} />
        <Down />
        <NodeCard id="publisher" states={states} models={models} />
        <Down />
        <div className={cn("rounded-2xl p-5 ring-1", gate.status === "waiting" ? "bg-amber-50 ring-amber-300 shadow-raised" : "bg-white ring-line")}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="grid size-10 place-items-center rounded-xl bg-gate text-amber-950">
                <Gavel className="size-5" aria-hidden />
              </span>
              <div>
                <p className="font-heading text-base font-semibold text-ink">Human approval gate</p>
                <p className="text-xs text-slate-600">{gate.detail ?? "MCP actions stay queued until an admin approves each one."}</p>
              </div>
            </div>
            {approveHref && gate.status === "waiting" && (
              <Link href={approveHref} className="rounded-lg bg-emerald-brand px-3 py-1.5 text-xs font-semibold text-ink shadow-sm">
                Review &amp; approve
              </Link>
            )}
          </div>
        </div>
        <Down />
        <NodeCard id="mcp-executor" states={states} models={models} />
      </div>
    </section>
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
      return p.error ? `${p.tool ?? "tool"} → error: ${p.error}` : `${p.tool} → ${JSON.stringify(p.output ?? p).slice(0, 140)}`;
    case "agent.handoff":
      return `→ ${p.to}${p.fee ? ` · ${p.fee} (${p.mentions} mentions)` : ""}`;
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

const rowTone = (e: LiveEvent) =>
  e.type === "agent.failed" ? "bg-red-50" : e.type === "qa.revision_requested" || e.type === "approval.requested" || e.type === "warning" ? "bg-amber-50/70" : "";

const TIMELINE_PREVIEW = 40;

function Timeline({ events }: { events: LiveEvent[] }) {
  const [showAll, setShowAll] = useState(false);
  const hidden = showAll ? 0 : Math.max(0, events.length - TIMELINE_PREVIEW);
  const shown = hidden ? events.slice(-TIMELINE_PREVIEW) : events;
  return (
    <section aria-label="Timeline" className="rounded-2xl border border-line bg-white shadow-card">
      <div className="flex items-center justify-between border-b border-line px-5 py-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
          Live event timeline
          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 ring-1 ring-emerald-200">{events.length} events</span>
        </h3>
        <span className="font-mono text-[11px] text-slate-500">expand a row for the full payload</span>
      </div>
      {hidden > 0 && (
        <button type="button" onClick={() => setShowAll(true)} className="w-full border-b border-line bg-slate-50 px-5 py-2 text-left text-xs font-semibold text-agent-deep hover:bg-slate-100">
          Show all {events.length} events ({hidden} earlier)
        </button>
      )}
      {events.length === 0 ? (
        <p className="p-5 text-sm text-slate-500">No events yet.</p>
      ) : (
        <ol className="divide-y divide-line text-sm">
          {shown.map((e) => (
            <li key={e.seq} className={cn("px-5 py-2", rowTone(e))}>
              <details>
                <summary className="flex cursor-pointer list-none items-baseline gap-3 [&::-webkit-details-marker]:hidden">
                  <span className="w-20 shrink-0 font-mono text-[11px] text-slate-500">
                    {new Date(e.createdAt).toLocaleTimeString("en-IN", { hour12: false, timeZone: "Asia/Kolkata" })}
                  </span>
                  <span className="w-32 shrink-0">
                    <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[11px] font-semibold text-agent-deep">{AGENT_LABEL[e.agentId] ?? e.agentId}</span>
                  </span>
                  <span className="w-28 shrink-0 text-[11px] text-slate-500">{typeLabel[e.type] ?? e.type}</span>
                  <span className={cn("line-clamp-2 min-w-0 text-slate-700", e.type === "agent.failed" && "text-red-700")}>{summary(e)}</span>
                </summary>
                <pre className="mt-2 max-h-80 overflow-auto rounded-lg bg-ink p-3 font-mono text-xs text-slate-300">{JSON.stringify(e.payload, null, 2)}</pre>
              </details>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
