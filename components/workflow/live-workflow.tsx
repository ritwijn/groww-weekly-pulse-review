"use client";

import {
  Ban,
  ChevronDown,
  ClipboardList,
  Download,
  FileText,
  Pause,
  PenLine,
  Play,
  Quote,
  RotateCcw,
  Save,
  Search,
  Shapes,
  ShieldCheck,
  Stamp,
  Tags,
  X,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import {
  APPROVAL_CONTINUE_EVENT,
  APPROVAL_GATE_EVENT,
  APPROVAL_REJECT_EVENT,
  PLAYBACK_END_EVENT,
  PLAYBACK_STEP_EVENT,
  RUN_BUSY_EVENT,
  RUN_IDLE_EVENT,
  recallPlay,
  rememberPlay,
} from "@/components/playback-events";
import {
  AGENT_LABEL,
  decisionsFrom,
  eventsFor,
  type LiveEvent,
  NODES,
  type NodeState,
  nodeStates,
  type NodeStatus,
  replayDelays,
  type CollectorSummary,
  workingCaption,
} from "./graph-model";
import { describeEvent, EventBody, modelName } from "./event-describe";
import { AgentGraph, AgentGraphList, type AgentGraphNode, type GraphStatus } from "./agent-graph";

const POLL_MS = 1500;

const statusPill: Record<NodeStatus, { text: string; cls: string }> = {
  idle: { text: "Not started", cls: "bg-slate-100 text-slate-500 ring-slate-200" },
  running: { text: "Running", cls: "bg-indigo-50 text-indigo-700 ring-indigo-200" },
  waiting: { text: "Waiting", cls: "bg-amber-50 text-amber-800 ring-amber-200" },
  done: { text: "Done", cls: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  failed: { text: "Failed", cls: "bg-red-50 text-red-700 ring-red-200" },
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
  collector,
  playKey,
}: {
  runId: string;
  initialEvents: LiveEvent[];
  initialActive: boolean;
  approveHref?: string;
  autoplay?: boolean;
  /** Window and collection numbers for the Collector card (absent while a run is still collecting). */
  collector?: CollectorSummary;
  /** Identifies this visitor run in the tab's memory, so a refresh resumes instead of restarting. */
  playKey?: string;
}) {
  const [events, setEvents] = useState<LiveEvent[]>(initialEvents);
  const [active, setActive] = useState(initialActive);
  const [replayAt, setReplayAt] = useState<number | null>(autoplay && !initialActive ? 0 : null);
  const [playing, setPlaying] = useState(Boolean(autoplay && !initialActive));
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
  // A rejection at the gate ends the visitor's run there: no approval, no saving.
  const [rejected, setRejected] = useState(false);
  const atGate = gateIndex >= 0 && replayAt === gateIndex && !gatePassed && !rejected;
  useEffect(() => {
    if (atGate) window.dispatchEvent(new Event(APPROVAL_GATE_EVENT));
  }, [atGate]);
  useEffect(() => {
    const onContinue = () => {
      setGatePassed(true);
      rememberPlay(playKey, "approved", "1");
    };
    const onReject = () => {
      setRejected(true);
      rememberPlay(playKey, "rejected", "1");
    };
    window.addEventListener(APPROVAL_CONTINUE_EVENT, onContinue);
    window.addEventListener(APPROVAL_REJECT_EVENT, onReject);
    return () => {
      window.removeEventListener(APPROVAL_CONTINUE_EVENT, onContinue);
      window.removeEventListener(APPROVAL_REJECT_EVENT, onReject);
    };
  }, [playKey]);

  // After a refresh, pick the visitor's run up where it was. A finished run shows as finished.
  // Read after mount (sessionStorage is browser-only), in a callback so the page's listeners are attached.
  useEffect(() => {
    if (!autoplay || !playKey) return;
    const t = setTimeout(() => {
      const pos = Number(recallPlay(playKey, "pos") ?? 0);
      const decided =
        recallPlay(playKey, "approved") === "1"
          ? "approved"
          : recallPlay(playKey, "rejected") === "1"
            ? "rejected"
            : null;
      if (decided === "approved") setGatePassed(true);
      if (decided === "rejected") setRejected(true);
      if (decided) window.dispatchEvent(new Event(APPROVAL_GATE_EVENT)); // shows the approval step, already decided
      if (pos > 0) setReplayAt(Math.min(pos, initialEvents.length));
    }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- restore once, on mount
  }, []);
  useEffect(() => {
    if (autoplay && replayAt !== null && replayAt > 0) rememberPlay(playKey, "pos", String(replayAt));
  }, [autoplay, playKey, replayAt]);

  const isPlaying = playing && replayAt !== null && replayAt < events.length && !atGate && !rejected;
  useEffect(() => {
    if (!isPlaying || replayAt === null) return;
    const t = setTimeout(() => setReplayAt((i) => (i === null ? null : i + 1)), delays[replayAt] ?? 100);
    return () => clearTimeout(t);
  }, [isPlaying, replayAt, delays]);

  // Tell the page (PlaybackStage) once an autoplayed run reaches its last event, so it can show the results.
  const announced = useRef(false);
  useEffect(() => {
    const reachedEnd = rejected || (replayAt !== null && events.length > 0 && replayAt >= events.length);
    if (!autoplay || announced.current || !reachedEnd) return;
    announced.current = true;
    window.dispatchEvent(new Event(PLAYBACK_END_EVENT));
  }, [autoplay, replayAt, events.length, rejected]);

  // While a run is in progress here (a live run, or a visitor's run that hasn't finished), other
  // "Analyze reviews" buttons on the page are disabled. Leaving the page frees them.
  const finished = autoplay
    ? rejected || (replayAt !== null && events.length > 0 && replayAt >= events.length)
    : !active;
  useEffect(() => {
    window.dispatchEvent(new Event(finished ? RUN_IDLE_EVENT : RUN_BUSY_EVENT));
  }, [finished]);
  useEffect(() => () => void window.dispatchEvent(new Event(RUN_IDLE_EVENT)), []);

  // After a rejection the recording stops at the gate: the approval and the saving never happen.
  const position = rejected && gateIndex >= 0 ? gateIndex : (replayAt ?? events.length);
  const visible = useMemo(() => events.slice(0, position), [events, position]);
  const states = useMemo(() => {
    const s = nodeStates(visible);
    if (rejected) s.admin = { status: "done", detail: "rejected: nothing saved" };
    return s;
  }, [visible, rejected]);
  const decisions = useMemo(
    () => (rejected ? { approved: [], rejected: ["doc", "email"] } : decisionsFrom(visible)),
    [rejected, visible],
  );
  // Which of the four plain steps the playback is in, for the stepper above the graph.
  const step = useMemo(() => (rejected ? 4 : stepFor(states, atGate)), [rejected, states, atGate]);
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

  const [reducedMotion, setReducedMotion] = useState(false);
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  const animateGraph = !reducedMotion;

  return (
    <div className="space-y-6">
      {/* Visitors' Analyze reviews shows the run as it happens: no player controls. Replay stays on a run's own page. */}
      {!autoplay && (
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
            {active ? "Live" : atGate ? "Waiting for approval" : replaying ? "Replaying" : "Run complete"}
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
        </div>
      )}

      <Topology
        states={states}
        approveHref={approveHref}
        onOpen={setOpenNode}
        decisions={decisions}
        collector={collector}
        animate={animateGraph}
      />
      {!autoplay && <Timeline events={visible} />}
      {openNode && (
        <NodeDrawer
          nodeId={openNode}
          events={eventsFor(openNode, visible)}
          state={states[openNode]}
          model={models[openNode]}
          collector={openNode === "collector" && states.collector?.status === "done" ? collector : undefined}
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

const VIEW_H = 115;
/** The run graph on the same canvas as the home preview; "rejected" is where a rejected action stops. */
const RUN_NODES: AgentGraphNode[] = [
  {
    id: "collector",
    label: "Collector",
    role: "gets new reviews",
    kind: "tool",
    icon: Download,
    x: 50,
    y: 5,
  },
  {
    id: "theme-analyst",
    label: "Theme Analyst",
    role: "finds the themes",
    kind: "agent",
    icon: Shapes,
    x: 26,
    y: 18.5,
  },
  {
    id: "fee-investigator",
    label: "Fee Investigator",
    role: "the misread fee",
    kind: "agent",
    icon: Search,
    x: 74,
    y: 18.5,
  },
  {
    id: "classifier",
    label: "Classifier",
    role: "sorts every review",
    kind: "tool",
    icon: Tags,
    x: 26,
    y: 31,
  },
  {
    id: "quote-curator",
    label: "Quote Curator",
    role: "picks real quotes",
    kind: "agent",
    icon: Quote,
    x: 26,
    y: 43.5,
  },
  {
    id: "pulse-writer",
    label: "Pulse Writer",
    role: "writes the pulse",
    kind: "agent",
    icon: PenLine,
    x: 26,
    y: 57,
  },
  {
    id: "explainer-writer",
    label: "Explainer Writer",
    role: "writes the explainer",
    kind: "agent",
    icon: FileText,
    x: 74,
    y: 57,
  },
  {
    id: "qa-critic",
    label: "QA Critic",
    role: "checks both drafts",
    kind: "agent",
    icon: ShieldCheck,
    x: 50,
    y: 70.5,
  },
  {
    id: "publisher",
    label: "Publisher",
    role: "queues 2 actions",
    kind: "agent",
    icon: ClipboardList,
    x: 50,
    y: 83,
  },
  {
    id: "admin",
    label: "Approval",
    role: "a person decides",
    kind: "gate",
    icon: Stamp,
    x: 50,
    y: 95.5,
  },
  {
    id: "mcp-executor",
    label: "Approved",
    role: "Doc + Gmail draft",
    kind: "tool",
    icon: Save,
    x: 26,
    y: 109,
  },
  { id: "rejected", label: "Rejected", role: "nothing is saved", kind: "out", icon: Ban, x: 74, y: 109 },
];
const RUN_EDGES: [string, string][] = [
  ["collector", "theme-analyst"],
  ["collector", "fee-investigator"],
  ["theme-analyst", "classifier"],
  ["classifier", "quote-curator"],
  ["quote-curator", "pulse-writer"],
  ["fee-investigator", "explainer-writer"],
  ["pulse-writer", "qa-critic"],
  ["explainer-writer", "qa-critic"],
  ["qa-critic", "publisher"],
  ["publisher", "admin"],
  ["admin", "mcp-executor"],
  ["admin", "rejected"],
];
const toGraph: Record<NodeStatus, GraphStatus> = {
  idle: "idle",
  running: "active",
  waiting: "waiting",
  done: "done",
  failed: "failed",
};

function Topology({
  states,
  approveHref,
  onOpen,
  decisions,
  animate,
  collector,
}: {
  states: Record<string, NodeState>;
  approveHref?: string;
  onOpen: (id: string) => void;
  /** Which actions were approved or rejected so far, from the event log. */
  decisions: { approved: string[]; rejected: string[] };
  animate: boolean;
  collector?: CollectorSummary;
}) {
  const statusOf = (id: string): GraphStatus => {
    if (id === "rejected") return decisions.rejected.length ? "stopped" : "idle";
    return toGraph[states[id]?.status ?? "idle"];
  };
  const roleOf = (id: string): string | undefined => {
    if (id === "rejected")
      return decisions.rejected.length > 1
        ? "nothing was saved"
        : decisions.rejected.length
          ? `${decisions.rejected[0] === "doc" ? "doc entry" : "email draft"} not saved`
          : undefined;
    if (id === "collector" && collector && states.collector?.status === "done")
      return `${collector.windowTotal.toLocaleString("en-IN")} reviews, 12 weeks`;
    if (id === "mcp-executor" && decisions.approved.length)
      return decisions.approved.map((a) => (a === "doc" ? "Google Doc" : "Gmail draft")).join(" and ");
    const s = states[id];
    if (!s) return undefined;
    if (s.detail) return s.detail;
    if (s.status === "done" && (s.tokens || s.durationMs))
      return [
        s.tokens ? `${s.tokens.toLocaleString("en-IN")} tokens` : "",
        s.durationMs ? `${Math.round(s.durationMs / 1000)} s` : "",
      ]
        .filter(Boolean)
        .join(", ");
    return undefined;
  };
  const workingNodes = RUN_NODES.filter((n) => statusOf(n.id) === "active");
  const working = workingNodes.map((n) => n.label);
  const agentWorking = workingNodes.some((n) => n.kind === "agent");
  const allRejected = decisions.rejected.length > 0 && decisions.approved.length === 0;
  const gateWaiting = states.admin?.status === "waiting";
  const caption = gateWaiting
    ? "Waiting for approval"
    : working.length
      ? workingCaption(workingNodes.map((n) => ({ label: n.label, detail: states[n.id]?.detail })))
      : states.collector?.status === "idle"
        ? "Not started"
        : RUN_NODES.some((n) => statusOf(n.id) === "failed")
          ? "Stopped with an error. Open the red card for details."
          : decisions.rejected.length && !decisions.approved.length
            ? "Rejected. Nothing was saved."
            : "Run complete";

  return (
    <section
      aria-label="Agent graph"
      className="rounded-md bg-white p-6 shadow-card ring-1 ring-black/[0.04]"
    >
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="font-heading text-lg font-semibold text-ink">The agents on this run</h3>
          <p className="mt-0.5 text-sm text-slate-500">Click a card to see its reasoning and tool calls.</p>
        </div>
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="size-2 rounded-sm bg-agent" /> AI agent
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="size-2 rounded-sm bg-emerald-deep" /> Code step
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="size-2 rounded-sm bg-gate" /> Approval
          </span>
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-y border-line py-3">
        <p className="flex items-center gap-2.5 text-sm text-slate-700" aria-live="polite">
          <span className="relative flex size-2.5 shrink-0">
            {(working.length > 0 || gateWaiting) && animate && (
              <span
                aria-hidden
                className={cn(
                  "absolute inline-flex size-full animate-ping rounded-full opacity-60",
                  gateWaiting
                    ? "bg-gate"
                    : agentWorking
                      ? "bg-agent"
                      : allRejected && !working.length
                        ? "bg-ink"
                        : "bg-emerald-deep",
                )}
              />
            )}
            <span
              aria-hidden
              className={cn(
                "relative inline-flex size-2.5 rounded-full",
                gateWaiting
                  ? "bg-gate"
                  : agentWorking
                    ? "bg-agent"
                    : allRejected && !working.length
                      ? "bg-ink"
                      : "bg-emerald-deep",
              )}
            />
          </span>
          {caption}
        </p>
        {approveHref && gateWaiting && (
          <Link href={approveHref} className="rounded-md bg-ink px-3 py-1.5 text-xs font-semibold text-white">
            Review &amp; approve
          </Link>
        )}
      </div>

      <div className="mx-auto mt-8 hidden max-w-[42rem] sm:block">
        <AgentGraph
          nodes={RUN_NODES}
          edges={RUN_EDGES}
          statusOf={statusOf}
          roleOf={roleOf}
          onOpen={(id) => id !== "rejected" && onOpen(id)}
          animate={animate}
          viewH={VIEW_H}
          cardWidth="14rem"
        />
      </div>
      <div className="mt-6 sm:hidden">
        <AgentGraphList
          nodes={RUN_NODES}
          statusOf={statusOf}
          roleOf={roleOf}
          onOpen={(id) => id !== "rejected" && onOpen(id)}
        />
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
  collector,
  onClose,
}: {
  nodeId: string;
  events: LiveEvent[];
  state?: NodeState;
  model?: string;
  collector?: CollectorSummary;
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
              {model && (
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px]">{modelName(model)}</span>
              )}
              {s.tokens || s.durationMs ? (
                <span>
                  {[
                    s.tokens ? `${s.tokens.toLocaleString("en-IN")} tokens` : "",
                    s.durationMs ? `${Math.round(s.durationMs / 1000)} s` : "",
                  ]
                    .filter(Boolean)
                    .join(", ")}
                </span>
              ) : null}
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
        {collector ? (
          <CollectorDetails c={collector} />
        ) : (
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
                  <span className="font-semibold text-agent-deep">{describeEvent(e).title}</span>
                  <span className="font-mono text-slate-400">
                    {new Date(e.createdAt).toLocaleTimeString("en-IN", {
                      hour12: false,
                      timeZone: "Asia/Kolkata",
                    })}
                  </span>
                </p>
                <EventBody e={e} />
              </li>
            ))}
          </ol>
        )}
      </aside>
    </div>
  );
}

/** The Collector in plain words: what the run worked on, then what that day's fetch added. */
function CollectorDetails({ c }: { c: CollectorSummary }) {
  const n = (x: number) => x.toLocaleString("en-IN");
  const day = (iso: string) =>
    new Date(iso).toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Kolkata",
    });
  return (
    <div className="flex-1 space-y-6 overflow-y-auto p-5 text-sm leading-relaxed text-slate-700">
      <div>
        <p className="text-[11px] font-semibold text-slate-500">Reviews this run worked on</p>
        <p className="mt-1 font-figure text-5xl leading-none text-ink">{n(c.windowTotal)}</p>
        <p className="mt-2">
          Every Play Store and App Store review from the last 12 weeks ({day(c.windowStart)} to{" "}
          {day(c.windowEnd)}).
        </p>
      </div>
      {c.analyzed != null && (
        <div className="border-t border-line pt-5">
          <p>
            <span className="font-semibold text-ink">{n(c.analyzed)}</span> had something specific to say and
            went on to the agents.{" "}
            {c.tooShort != null && (
              <>
                {n(c.tooShort)} were too short{c.generic ? ` and ${n(c.generic)} were generic praise` : ""},
                so they were left out of themes and quotes but still count toward totals and ratings.
              </>
            )}
          </p>
        </div>
      )}
      <div className="border-t border-line pt-5">
        <p>
          Before the run, the Collector checked both stores for anything newer than the reviews already
          stored. It fetched {n(c.fetched)}, dropped {n(c.droppedInCleaning)} with no text or not in English,
          and added <span className="font-semibold text-ink">{n(c.newCount)}</span> that weren&rsquo;t stored
          yet. The rest of the window was collected on earlier days.
        </p>
      </div>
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
