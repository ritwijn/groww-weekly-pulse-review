"use client";

import { Check, ChevronDown, Gavel, GitFork, Pause, Play, RotateCcw, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import {
  APPROVAL_CONTINUE_EVENT,
  APPROVAL_GATE_EVENT,
  PLAYBACK_END_EVENT,
  PLAYBACK_STEP_EVENT,
} from "@/components/playback-events";
import {
  AGENT_LABEL,
  decisionsFrom,
  eventsFor,
  type LinkState,
  linkInto,
  type LiveEvent,
  NODES,
  type NodeState,
  nodeStates,
  type NodeStatus,
  replayDelays,
} from "./graph-model";

const POLL_MS = 1500;

const statusPill: Record<NodeStatus, { text: string; cls: string }> = {
  idle: { text: "Not started", cls: "bg-slate-100 text-slate-500 ring-slate-200" },
  running: { text: "Running", cls: "bg-indigo-50 text-indigo-700 ring-indigo-200" },
  waiting: { text: "Waiting", cls: "bg-amber-50 text-amber-800 ring-amber-200" },
  done: { text: "Done", cls: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  failed: { text: "Failed", cls: "bg-red-50 text-red-700 ring-red-200" },
};
const cardBorder: Record<NodeStatus, string> = {
  idle: "border-dashed border-slate-200 bg-white/70",
  running: "border-agent node-running",
  waiting: "border-gate",
  done: "border-emerald-200",
  failed: "border-red-400",
};
const linkStroke: Record<LinkState, string> = {
  idle: "#cbd5e1",
  flow: "#6366f1",
  done: "#00b386",
  gate: "#f59e0b",
  failed: "#ef4444",
  stopped: "#16213d",
};

/**
 * Live workflow view [AG-5, AG-6]. While a run is active it polls the event log; finished runs can
 * be replayed at real pace (compressed to about a minute). `autoplay` starts a replay on load.
 */
export function LiveWorkflow({
  runId,
  initialEvents,
  initialActive,
  approveHref,
  autoplay,
}: {
  runId: string;
  initialEvents: LiveEvent[];
  initialActive: boolean;
  approveHref?: string;
  autoplay?: boolean;
}) {
  const [events, setEvents] = useState<LiveEvent[]>(initialEvents);
  const [active, setActive] = useState(initialActive);
  const [replayAt, setReplayAt] = useState<number | null>(autoplay && !initialActive ? 0 : null);
  const [playing, setPlaying] = useState(Boolean(autoplay && !initialActive));
  const [speed, setSpeed] = useState(1);
  const [openNode, setOpenNode] = useState<string | null>(null);
  const lastSeq = useRef(initialEvents.at(-1)?.seq ?? 0);
  const delays = useMemo(() => replayDelays(events), [events]);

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

  // In an autoplayed run, playback waits at the human gate until the visitor approves (no real action).
  const gateIndex = useMemo(
    () => (autoplay ? events.findIndex((e) => e.type === "approval.decided") : -1),
    [autoplay, events],
  );
  const [gatePassed, setGatePassed] = useState(false);
  const atGate = gateIndex >= 0 && replayAt === gateIndex && !gatePassed;
  useEffect(() => {
    if (atGate) window.dispatchEvent(new Event(APPROVAL_GATE_EVENT));
  }, [atGate]);
  useEffect(() => {
    const onContinue = () => setGatePassed(true);
    window.addEventListener(APPROVAL_CONTINUE_EVENT, onContinue);
    return () => window.removeEventListener(APPROVAL_CONTINUE_EVENT, onContinue);
  }, []);

  const isPlaying = playing && replayAt !== null && replayAt < events.length && !atGate;
  useEffect(() => {
    if (!isPlaying || replayAt === null) return;
    const t = setTimeout(
      () => setReplayAt((i) => (i === null ? null : i + 1)),
      (delays[replayAt] ?? 100) / speed,
    );
    return () => clearTimeout(t);
  }, [isPlaying, replayAt, speed, delays]);

  // Tell the page (PlaybackStage) once an autoplayed run reaches its last event, so it can show the results.
  const announced = useRef(false);
  useEffect(() => {
    if (
      !autoplay ||
      announced.current ||
      replayAt === null ||
      events.length === 0 ||
      replayAt < events.length
    )
      return;
    announced.current = true;
    window.dispatchEvent(new Event(PLAYBACK_END_EVENT));
  }, [autoplay, replayAt, events.length]);

  const position = replayAt ?? events.length;
  const visible = useMemo(() => events.slice(0, position), [events, position]);
  const states = useMemo(() => nodeStates(visible), [visible]);
  // Which of the four plain steps the playback is in, for the stepper above the graph.
  const step = useMemo(() => stepFor(states, atGate), [states, atGate]);
  useEffect(() => {
    if (autoplay) window.dispatchEvent(new CustomEvent(PLAYBACK_STEP_EVENT, { detail: step }));
  }, [autoplay, step]);

  const models = useMemo(() => {
    const m: Record<string, string> = {};
    for (const e of events)
      if (e.type === "agent.started" && e.payload.model)
        m[e.agentId] = String(e.payload.model).split("/").pop()!;
    return m;
  }, [events]);

  const togglePlay = useCallback(() => {
    if (atGate) return void window.dispatchEvent(new Event(APPROVAL_CONTINUE_EVENT));
    if (isPlaying) return setPlaying(false);
    if (replayAt === null || replayAt >= events.length) setReplayAt(0);
    setPlaying(true);
  }, [atGate, isPlaying, replayAt, events.length]);

  const replaying = replayAt !== null && replayAt < events.length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-4 rounded-md bg-white p-2 pr-4 shadow-card ring-1 ring-black/[0.04] ">
        <button
          type="button"
          onClick={togglePlay}
          disabled={active || events.length === 0}
          aria-label={isPlaying ? "Pause" : "Play the run"}
          className="grid size-11 place-items-center rounded-full bg-ink text-white  transition hover:bg-[#24315a] disabled:opacity-40"
        >
          {isPlaying ? (
            <Pause className="size-5" aria-hidden />
          ) : replayAt !== null && replayAt >= events.length ? (
            <RotateCcw className="size-5" aria-hidden />
          ) : (
            <Play className="size-5" aria-hidden />
          )}
        </button>
        <span className="inline-flex items-center gap-1.5 rounded bg-white px-2.5 py-1 text-[11px] font-semibold ring-1 ring-line">
          <span
            aria-hidden
            className={cn(
              "size-2 rounded-full",
              active
                ? "bg-red-500 animate-pulse-dot"
                : replaying
                  ? "bg-agent animate-pulse-dot"
                  : "bg-slate-400",
            )}
          />
          {active ? "LIVE" : atGate ? "WAITING FOR APPROVAL" : replaying ? "RUNNING" : "RUN COMPLETE"}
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
          aria-label="Playback position"
          style={{
            background: `linear-gradient(to right, #00b386 ${events.length ? (position / events.length) * 100 : 0}%, #e2e8f0 0)`,
          }}
          className="h-1.5 min-w-40 flex-1 cursor-pointer appearance-none rounded-full disabled:cursor-default [&::-moz-range-thumb]:size-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-emerald-deep [&::-webkit-slider-thumb]:size-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-emerald-deep [&::-webkit-slider-thumb]:shadow-[0_0_0_4px_rgba(0,179,134,0.18)]"
        />
        <div
          className="flex rounded-full bg-slate-100 p-0.5 text-xs"
          role="group"
          aria-label="Playback speed"
        >
          {[1, 2, 4].map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSpeed(s)}
              aria-pressed={speed === s}
              className={cn(
                "rounded px-2.5 py-1 font-semibold",
                speed === s ? "bg-white text-ink shadow-sm" : "text-slate-500",
              )}
            >
              {s}×
            </button>
          ))}
        </div>
      </div>

      <Topology
        states={states}
        models={models}
        approveHref={approveHref}
        onOpen={setOpenNode}
        decisions={decisionsFrom(visible)}
      />
      {!autoplay && <Timeline events={visible} />}
      {openNode && (
        <NodeDrawer
          nodeId={openNode}
          events={eventsFor(openNode, visible)}
          state={states[openNode]}
          model={models[openNode]}
          onClose={() => setOpenNode(null)}
        />
      )}
    </div>
  );
}

/** Maps node states to the four steps: collect, find themes, write, approve (4 = all done). */
function stepFor(states: Record<string, NodeState>, atGate: boolean): number {
  const st = (id: string) => states[id]?.status;
  const started = (...ids: string[]) =>
    ids.some((id) => st(id) === "running" || st(id) === "done" || st(id) === "waiting");
  if (st("mcp-executor") === "done" && !atGate) return 4;
  if (atGate || started("admin", "mcp-executor")) return 3;
  if (started("pulse-writer", "explainer-writer", "qa-critic", "publisher")) return 2;
  if (started("theme-analyst", "fee-investigator", "classifier", "quote-curator")) return 1;
  return 0;
}

/* ---------- Topology ---------- */

function NodeCard({
  id,
  states,
  models,
  onOpen,
}: {
  id: string;
  states: Record<string, NodeState>;
  models: Record<string, string>;
  onOpen: (id: string) => void;
}) {
  const node = NODES.find((n) => n.id === id)!;
  const s = states[id] ?? { status: "idle" as NodeStatus };
  const pill = statusPill[s.status];
  return (
    <button
      type="button"
      onClick={() => onOpen(id)}
      className={cn(
        "relative w-full rounded-md border-2 bg-white p-3.5 text-left transition duration-300 hover:-translate-y-0.5 hover:shadow-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        cardBorder[s.status],
      )}
      aria-label={`${node.label}: ${pill.text}. Open details`}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-semibold text-ink">
          <span
            aria-hidden
            className={cn(
              "size-2 rounded-full",
              node.kind === "Agent"
                ? "bg-agent"
                : node.kind === "Human gate"
                  ? "bg-gate"
                  : "bg-emerald-brand",
              s.status === "running" && "animate-pulse-dot",
            )}
          />
          {node.label}
        </p>
        <span
          className={cn(
            "inline-flex shrink-0 items-center gap-1 rounded px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset transition-colors duration-300",
            pill.cls,
          )}
        >
          {s.status === "done" && <Check className="pop-in size-3" aria-hidden />}
          {pill.text}
        </span>
      </div>
      <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
        <span>{node.kind}</span>
        {models[id] && (
          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">{models[id]}</span>
        )}
      </p>
      {s.detail && <p className="mt-1.5 line-clamp-2 text-xs text-slate-600">{s.detail}</p>}
      {(s.tokens || s.durationMs) && (
        <p className="mt-1.5 text-[11px] text-slate-500">
          {s.tokens ? `${s.tokens.toLocaleString("en-IN")} tokens` : ""}
          {s.tokens && s.durationMs ? " · " : ""}
          {s.durationMs ? `${Math.round(s.durationMs / 1000)} s` : ""}
        </p>
      )}
    </button>
  );
}

const dashCls = (s: LinkState) =>
  s === "flow" ? "connector-flow" : s === "idle" ? "[stroke-dasharray:4_4]" : "";

/** Fixed-size arrowhead, drawn separately so stretched lines never distort it. */
function ArrowHead({ state, className }: { state: LinkState; className?: string }) {
  return (
    <svg className={cn("size-3", className)} viewBox="0 0 12 12" aria-hidden>
      <path
        d="M2 3 L6 9 L10 3"
        fill="none"
        stroke={linkStroke[state]}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** A vertical connector: a line (fixed or growing) ending in an arrowhead. */
function VLink({ state, grow }: { state: LinkState; grow?: boolean }) {
  return (
    <div className={cn("flex flex-col items-center", grow ? "min-h-7 flex-1" : "h-7")} aria-hidden>
      <svg className="w-0.5 flex-1 overflow-visible" preserveAspectRatio="none" viewBox="0 0 2 10">
        <line
          x1="1"
          y1="0"
          x2="1"
          y2="10"
          stroke={linkStroke[state]}
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
          className={dashCls(state)}
        />
      </svg>
      <ArrowHead state={state} className="-mt-1" />
    </div>
  );
}

/** Fork (one into two) or join (two into one) between full-width rows. */
function Branch({
  kind,
  left,
  right,
  out,
}: {
  kind: "fork" | "join";
  left: LinkState;
  right: LinkState;
  out?: LinkState;
}) {
  const l = kind === "fork" ? "M50 0 V18 H25 V40" : "M25 0 V20 H50";
  const r = kind === "fork" ? "M50 0 V18 H75 V40" : "M75 0 V20 H50";
  return (
    <div className="relative hidden h-12 md:block" aria-hidden>
      <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 40" preserveAspectRatio="none">
        <path
          d={l}
          fill="none"
          stroke={linkStroke[left]}
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
          className={dashCls(left)}
        />
        <path
          d={r}
          fill="none"
          stroke={linkStroke[right]}
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
          className={dashCls(right)}
        />
        {kind === "join" && (
          <path
            d="M50 20 V40"
            fill="none"
            stroke={linkStroke[out ?? "idle"]}
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
            className={dashCls(out ?? "idle")}
          />
        )}
      </svg>
      {kind === "fork" ? (
        <>
          <ArrowHead state={left} className="absolute -bottom-1 left-1/4 -translate-x-1/2" />
          <ArrowHead state={right} className="absolute -bottom-1 left-3/4 -translate-x-1/2" />
        </>
      ) : (
        <ArrowHead state={out ?? "idle"} className="absolute -bottom-1 left-1/2 -translate-x-1/2" />
      )}
    </div>
  );
}

function Topology({
  states,
  models,
  approveHref,
  onOpen,
  decisions,
}: {
  states: Record<string, NodeState>;
  models: Record<string, string>;
  approveHref?: string;
  onOpen: (id: string) => void;
  /** Which actions were approved or rejected so far, from the event log. */
  decisions: { approved: string[]; rejected: string[] };
}) {
  const st = (id: string) => states[id]?.status;
  const into = (id: string) => linkInto(st(id), id === "admin");
  const gate = states.admin ?? { status: "idle" as NodeStatus };
  const card = (id: string) => <NodeCard id={id} states={states} models={models} onOpen={onOpen} />;
  const branchReady = (last: string): LinkState =>
    st(last) === "done" ? "done" : st(last) === "failed" ? "failed" : "idle";

  return (
    <section
      aria-label="Agent graph"
      className="rounded-md bg-white ring-1 ring-black/[0.04] p-6 shadow-card"
    >
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 font-heading text-lg font-semibold text-ink">
            <GitFork className="size-5 text-emerald-deep" aria-hidden /> Agent state machine &amp; parallel
            branches
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Click any node for its reasoning and tool calls. Counts and checks are code; agents choose their
            own tool calls.
          </p>
        </div>
        <div className="flex flex-wrap gap-3 text-[11px] text-slate-600">
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-emerald-brand" aria-hidden />
            Tool step
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-agent" aria-hidden />
            AI agent
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-gate" aria-hidden />
            Human gate
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-0.5 w-4 rounded bg-agent" aria-hidden />
            flowing
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-0.5 w-4 rounded bg-emerald-deep" aria-hidden />
            done
          </span>
        </div>
      </div>

      <div className="mx-auto max-w-md">{card("collector")}</div>
      <Branch kind="fork" left={into("theme-analyst")} right={into("fee-investigator")} />
      <div className="md:hidden">
        <VLink state={into("theme-analyst")} />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="flex flex-col rounded-md bg-slate-50 p-3 ring-1 ring-line">
          <p className="mb-2 text-[11px] font-semibold text-agent-deep">Themes and the pulse</p>
          {card("theme-analyst")}
          <VLink state={into("classifier")} />
          {card("classifier")}
          <VLink state={into("quote-curator")} />
          {card("quote-curator")}
          <VLink state={into("pulse-writer")} />
          {card("pulse-writer")}
        </div>
        <div className="flex flex-col rounded-md bg-slate-50 p-3 ring-1 ring-line">
          <p className="mb-2 text-[11px] font-semibold text-gate-deep">The fee explainer</p>
          {card("fee-investigator")}
          <VLink state={into("explainer-writer")} />
          {card("explainer-writer")}
          {/* Track B is shorter; this line carries it down to where both branches join. */}
          <VLink state={branchReady("explainer-writer")} grow />
        </div>
      </div>

      <Branch
        kind="join"
        left={branchReady("pulse-writer")}
        right={branchReady("explainer-writer")}
        out={into("qa-critic")}
      />
      <div className="md:hidden">
        <VLink state={into("qa-critic")} />
      </div>

      <div className="mx-auto max-w-lg">
        {card("qa-critic")}
        <VLink state={into("publisher")} />
        {card("publisher")}
        <VLink state={into("admin")} />
        <button
          type="button"
          onClick={() => onOpen("admin")}
          className={cn(
            "w-full rounded-md p-5 text-left ring-1 transition duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            gate.status === "waiting"
              ? "gate-waiting bg-amber-50 ring-amber-300"
              : gate.status === "done"
                ? "bg-emerald-50/60 ring-emerald-200"
                : "bg-white ring-line",
          )}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="grid size-10 place-items-center rounded-md bg-gate text-amber-950">
                <Gavel className="size-5" aria-hidden />
              </span>
              <div>
                <p className="font-heading text-base font-semibold text-ink">Human approval gate</p>
                <p className="text-xs text-slate-600">
                  {gate.detail ?? "MCP actions stay queued until an admin approves each one."}
                </p>
              </div>
            </div>
            {approveHref && gate.status === "waiting" && (
              <Link
                href={approveHref}
                onClick={(e) => e.stopPropagation()}
                className="rounded bg-ink px-3 py-1.5 text-xs font-semibold text-white "
              >
                Review &amp; approve
              </Link>
            )}
          </div>
        </button>
      </div>

      {/* After the gate the run forks: approved actions go to MCP; rejected ones stop with nothing written. */}
      <div className="mx-auto max-w-3xl">
        <Branch
          kind="fork"
          left={decisions.approved.length ? into("mcp-executor") : "idle"}
          right={decisions.rejected.length ? "stopped" : "idle"}
        />
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <p className="mb-2 text-xs font-semibold text-emerald-deep md:text-center">Approved</p>
            <div className="md:hidden">
              <VLink state={into("mcp-executor")} />
            </div>
            {card("mcp-executor")}
          </div>
          <div>
            <p className="mb-2 text-xs font-semibold text-slate-600 md:text-center">Rejected</p>
            <div
              className={cn(
                "rounded-md border-2 p-3.5 transition-colors duration-300",
                decisions.rejected.length
                  ? "border-ink bg-white"
                  : "border-dashed border-slate-200 bg-white/70",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <span aria-hidden className="size-2 bg-ink" />
                  Nothing is saved
                </p>
                <span
                  className={cn(
                    "shrink-0 rounded px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset",
                    decisions.rejected.length
                      ? "bg-ink text-white ring-ink"
                      : "bg-slate-100 text-slate-500 ring-slate-200",
                  )}
                >
                  {decisions.rejected.length ? "Stopped" : "Not used"}
                </span>
              </div>
              {decisions.rejected.length > 0 && (
                <p className="mt-1.5 text-xs text-slate-600">
                  {decisions.rejected
                    .map((a) => (a === "doc" ? "The doc entry" : "The email draft"))
                    .join(" and ")}{" "}
                  {decisions.rejected.length > 1 ? "were" : "was"} rejected.
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------- Node drawer ---------- */

function NodeDrawer({
  nodeId,
  events,
  state,
  model,
  onClose,
}: {
  nodeId: string;
  events: LiveEvent[];
  state?: NodeState;
  model?: string;
  onClose: () => void;
}) {
  const node = NODES.find((n) => n.id === nodeId)!;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const s = state ?? { status: "idle" as NodeStatus };
  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={`${node.label} details`}
    >
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0 bg-ink/20 backdrop-blur-[2px] animate-in fade-in"
      />
      <aside className="relative flex h-full w-full max-w-xl flex-col bg-white shadow-2xl animate-in slide-in-from-right duration-200">
        <header className="flex items-start justify-between gap-3 border-b border-line p-5">
          <div>
            <p className="text-[11px] font-semibold text-slate-500">{node.kind}</p>
            <h2 className="font-heading text-xl font-semibold text-ink">{node.label}</h2>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <span
                className={cn(
                  "rounded px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset",
                  statusPill[s.status].cls,
                )}
              >
                {statusPill[s.status].text}
              </span>
              {model && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px]">{model}</span>}
              {s.tokens ? <span className="font-mono">{s.tokens.toLocaleString("en-IN")} tokens</span> : null}
              {s.durationMs ? <span className="font-mono">{Math.round(s.durationMs / 1000)} s</span> : null}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            aria-label="Close details"
          >
            <X className="size-5" />
          </button>
        </header>
        <ol className="flex-1 space-y-3 overflow-y-auto p-5">
          {events.length === 0 && (
            <li className="text-sm text-slate-500">Nothing recorded for this step yet.</li>
          )}
          {events.map((e) => (
            <li
              key={e.seq}
              className="rounded-md bg-slate-50 p-3 ring-1 ring-line animate-in fade-in slide-in-from-bottom-1"
            >
              <p className="mb-1 flex items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-agent-deep">{typeLabel[e.type] ?? e.type}</span>
                <span className="font-mono text-slate-400">
                  {new Date(e.createdAt).toLocaleTimeString("en-IN", {
                    hour12: false,
                    timeZone: "Asia/Kolkata",
                  })}
                </span>
              </p>
              {e.type === "agent.thinking" ? (
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
                  {String(e.payload.text ?? "")}
                </p>
              ) : (
                <pre className="max-h-64 overflow-auto rounded-lg bg-ink p-2.5 text-xs leading-relaxed text-slate-300">
                  {JSON.stringify(e.payload, null, 2)}
                </pre>
              )}
            </li>
          ))}
        </ol>
      </aside>
    </div>
  );
}

/* ---------- Timeline ---------- */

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
      return p.error
        ? `${p.tool ?? "tool"} → error: ${p.error}`
        : `${p.tool} → ${JSON.stringify(p.output ?? p).slice(0, 140)}`;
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
  e.type === "agent.failed"
    ? "bg-red-50"
    : e.type === "qa.revision_requested" || e.type === "approval.requested" || e.type === "warning"
      ? "bg-amber-50/70"
      : "";

const TIMELINE_PREVIEW = 40;

/** The event timeline, newest first, with a show/hide toggle. */
export function Timeline({ events, defaultOpen = true }: { events: LiveEvent[]; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const [showAll, setShowAll] = useState(false);
  const hidden = showAll ? 0 : Math.max(0, events.length - TIMELINE_PREVIEW);
  const shown = (hidden ? events.slice(-TIMELINE_PREVIEW) : events).slice().reverse();
  return (
    <section aria-label="Timeline" className="rounded-md bg-white ring-1 ring-black/[0.04] shadow-card">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className={cn(
          "flex w-full items-center justify-between gap-3 px-5 py-3 text-left",
          open && "border-b border-line",
        )}
      >
        <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
          Event timeline
          <span className="rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 ring-1 ring-emerald-200">
            {events.length} events
          </span>
        </h3>
        <span className="flex items-center gap-3 text-xs font-semibold text-agent-deep">
          {open && (
            <span className="hidden text-xs font-normal text-slate-500 sm:inline">
              Newest first. Open a row to see its data.
            </span>
          )}
          {open ? "Hide" : "Show"}
          <ChevronDown
            className={cn("size-4 transition-transform duration-200", open && "rotate-180")}
            aria-hidden
          />
        </span>
      </button>
      {!open ? null : events.length === 0 ? (
        <p className="p-5 text-sm text-slate-500">No events yet.</p>
      ) : (
        <ol className="divide-y divide-line text-sm">
          {shown.map((e) => (
            <li
              key={e.seq}
              className={cn("px-5 py-2 animate-in fade-in slide-in-from-top-1 duration-300", rowTone(e))}
            >
              <details>
                <summary className="flex cursor-pointer list-none items-baseline gap-3 [&::-webkit-details-marker]:hidden">
                  <span className="w-20 shrink-0 text-xs text-slate-500">
                    {new Date(e.createdAt).toLocaleTimeString("en-IN", {
                      hour12: false,
                      timeZone: "Asia/Kolkata",
                    })}
                  </span>
                  <span className="w-32 shrink-0">
                    <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[11px] font-semibold text-agent-deep">
                      {AGENT_LABEL[e.agentId] ?? e.agentId}
                    </span>
                  </span>
                  <span className="w-28 shrink-0 text-[11px] text-slate-500">
                    {typeLabel[e.type] ?? e.type}
                  </span>
                  <span
                    className={cn(
                      "line-clamp-2 min-w-0 text-slate-700",
                      e.type === "agent.failed" && "text-red-700",
                    )}
                  >
                    {summary(e)}
                  </span>
                </summary>
                <pre className="mt-2 max-h-80 overflow-auto rounded-lg bg-ink p-3 font-mono text-xs text-slate-300">
                  {JSON.stringify(e.payload, null, 2)}
                </pre>
              </details>
            </li>
          ))}
        </ol>
      )}
      {open && hidden > 0 && (
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className="w-full border-t border-line bg-slate-50 px-5 py-2 text-left text-xs font-semibold text-agent-deep hover:bg-slate-100"
        >
          Show all {events.length} events ({hidden} earlier)
        </button>
      )}
    </section>
  );
}
