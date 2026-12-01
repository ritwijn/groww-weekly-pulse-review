"use client";

import { Check, X, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type GraphKind = "tool" | "agent" | "gate" | "out";
export type GraphStatus = "idle" | "active" | "waiting" | "done" | "failed" | "stopped";

export interface AgentGraphNode {
  id: string;
  label: string;
  role: string;
  kind: GraphKind;
  icon: LucideIcon;
  x: number; // centre, in viewBox units (0–100)
  y: number;
}

const NODE_H = 7; // viewBox units: lines start and end at the node edges

export const TONE: Record<GraphKind, { tile: string; ring: string; glow: string; line: string; spin: string }> = {
  agent: {
    tile: "bg-agent/10 text-agent",
    ring: "border-agent",
    glow: "shadow-[0_0_0_4px_rgba(68,51,200,0.12),0_8px_20px_-8px_rgba(68,51,200,0.45)]",
    line: "#4433c8",
    spin: "text-agent",
  },
  tool: {
    tile: "bg-emerald-deep/10 text-emerald-deep",
    ring: "border-emerald-deep",
    glow: "shadow-[0_0_0_4px_rgba(0,138,102,0.12),0_8px_20px_-8px_rgba(0,138,102,0.45)]",
    line: "#008a66",
    spin: "text-emerald-deep",
  },
  gate: {
    tile: "bg-gate/15 text-gate-deep",
    ring: "border-gate",
    glow: "shadow-[0_0_0_4px_rgba(245,158,11,0.18),0_8px_20px_-8px_rgba(217,119,6,0.5)]",
    line: "#d97706",
    spin: "text-gate-deep",
  },
  out: {
    tile: "bg-ink/[0.07] text-ink",
    ring: "border-ink",
    glow: "shadow-[0_0_0_4px_rgba(22,33,61,0.1),0_8px_20px_-8px_rgba(22,33,61,0.4)]",
    line: "#16213d",
    spin: "text-ink",
  },
};

const WAIT = TONE.gate;

function edgeColor(status: GraphStatus, kind: GraphKind): string {
  switch (status) {
    case "active":
      return TONE[kind].line;
    case "waiting":
      return WAIT.line;
    case "done":
      return "#008a66";
    case "failed":
      return "#c8102e";
    case "stopped":
      return "#16213d";
    default:
      return "#cfd8cc";
  }
}

/**
 * The agent graph: cards placed on a vertical canvas, joined by curved connectors. A glowing packet
 * travels along each line into a node that is working. Used by the home preview and by each run.
 */
export function AgentGraph({
  nodes,
  edges,
  statusOf,
  roleOf,
  onOpen,
  animate,
  viewH,
  className,
  cardWidth = "11.5rem",
}: {
  nodes: AgentGraphNode[];
  edges: [string, string][];
  statusOf: (id: string) => GraphStatus;
  /** Second line of a card; defaults to the node's role. */
  roleOf?: (id: string) => string | undefined;
  /** Makes cards buttons (e.g. to open a node's details). */
  onOpen?: (id: string) => void;
  animate: boolean;
  viewH: number;
  className?: string;
  /** CSS width of each card; wider canvases can afford wider cards. */
  cardWidth?: string;
}) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const pathFor = (from: string, to: string) => {
    const a = byId.get(from)!;
    const b = byId.get(to)!;
    const y1 = a.y + NODE_H / 2;
    const y2 = b.y - NODE_H / 2;
    const mid = (y1 + y2) / 2;
    return `M ${a.x} ${y1} C ${a.x} ${mid}, ${b.x} ${mid}, ${b.x} ${y2}`;
  };

  return (
    <div className={cn("relative w-full", className)} style={{ aspectRatio: `100 / ${viewH}` }}>
      <svg className="absolute inset-0 h-full w-full overflow-visible" viewBox={`0 0 100 ${viewH}`} aria-hidden>
        <defs>
          <filter id="packet-glow" x="-200%" y="-200%" width="500%" height="500%">
            <feGaussianBlur stdDeviation="0.9" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        {edges.map(([from, to]) => {
          const d = pathFor(from, to);
          const into = statusOf(to);
          const color = edgeColor(into, byId.get(to)!.kind);
          const moving = into === "active" || (into === "waiting" && byId.get(to)!.kind !== "gate");
          return (
            <g key={`${from}-${to}`}>
              <path
                d={d}
                fill="none"
                stroke={color}
                strokeWidth={into === "idle" ? 1.5 : 2}
                strokeDasharray={into === "idle" ? "3 4" : undefined}
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
                className="transition-[stroke] duration-500"
              />
              {animate && moving && (
                <circle r="1.1" fill={color} filter="url(#packet-glow)">
                  <animateMotion
                    dur="1.1s"
                    repeatCount="indefinite"
                    path={d}
                    keyPoints="0;1"
                    keyTimes="0;1"
                    calcMode="spline"
                    keySplines="0.45 0 0.55 1"
                  />
                </circle>
              )}
            </g>
          );
        })}
      </svg>

      {nodes.map((n) => {
        const st = statusOf(n.id);
        const tone = st === "waiting" ? WAIT : TONE[n.kind];
        const Icon = n.icon;
        const role = roleOf?.(n.id) ?? n.role;
        const live = st === "active" || st === "waiting";
        const body = (
          <>
            <span
              className={cn(
                "grid size-8 shrink-0 place-items-center rounded-md transition-colors duration-500",
                st === "idle" ? "bg-slate-100 text-slate-400" : st === "failed" ? "bg-debit/10 text-debit" : tone.tile,
              )}
            >
              <Icon className="size-4" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span
                className={cn(
                  "block truncate text-[13px] font-semibold leading-tight",
                  st === "idle" ? "text-slate-600" : "text-ink",
                )}
              >
                {n.label}
              </span>
              <span className="block truncate text-[11px] leading-tight text-slate-500">{role}</span>
            </span>
            <span className="grid size-5 shrink-0 place-items-center">
              {live &&
                (n.kind === "gate" ? (
                  <span aria-hidden className="size-2.5 animate-pulse rounded-full bg-gate" />
                ) : (
                  <span
                    aria-hidden
                    className={cn(
                      "size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent",
                      tone.spin,
                    )}
                  />
                ))}
              {st === "done" && (
                <span className="pop-in grid size-4 place-items-center rounded-full bg-emerald-deep text-white">
                  <Check className="size-2.5" strokeWidth={3} aria-hidden />
                </span>
              )}
              {st === "failed" && (
                <span className="grid size-4 place-items-center rounded-full bg-debit text-white">
                  <X className="size-2.5" strokeWidth={3} aria-hidden />
                </span>
              )}
              {st === "stopped" && <span aria-hidden className="size-3 rounded-[2px] bg-ink" />}
            </span>
            {live && (
              <span
                aria-hidden
                className="node-shimmer absolute inset-x-0 bottom-0 h-0.5"
                style={{ ["--shimmer" as string]: tone.line }}
              />
            )}
          </>
        );
        const cls = cn(
          "absolute flex -translate-x-1/2 -translate-y-1/2 items-center gap-2.5 overflow-hidden rounded-lg border bg-white py-1.5 pr-2.5 pl-1.5 text-left transition-all duration-500",
          st === "idle" && "border-line opacity-70",
          live && cn(tone.ring, tone.glow, "scale-[1.04]"),
          n.kind === "gate" && st === "waiting" && "gate-waiting",
          st === "done" && "border-emerald-deep/40 shadow-[0_1px_0_rgba(22,33,61,0.05)]",
          st === "failed" && "border-debit",
          st === "stopped" && "border-ink",
          onOpen && "cursor-pointer hover:border-ink/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        );
        const style = { left: `${n.x}%`, top: `${(n.y / viewH) * 100}%`, width: cardWidth };
        return onOpen ? (
          <button
            key={n.id}
            type="button"
            onClick={() => onOpen(n.id)}
            className={cls}
            style={style}
            aria-label={`${n.label}: ${st === "active" ? "working" : st}. Open details`}
          >
            {body}
          </button>
        ) : (
          <div key={n.id} className={cls} style={style}>
            {body}
          </div>
        );
      })}
    </div>
  );
}

/** Stacked cards for narrow screens, where the canvas would be too cramped. */
export function AgentGraphList({
  nodes,
  statusOf,
  roleOf,
  onOpen,
}: {
  nodes: AgentGraphNode[];
  statusOf: (id: string) => GraphStatus;
  roleOf?: (id: string) => string | undefined;
  onOpen?: (id: string) => void;
}) {
  return (
    <ol className="space-y-2">
      {nodes.map((n) => {
        const st = statusOf(n.id);
        const tone = st === "waiting" ? WAIT : TONE[n.kind];
        const Icon = n.icon;
        return (
          <li key={n.id}>
            <button
              type="button"
              onClick={() => onOpen?.(n.id)}
              className={cn(
                "flex w-full items-center gap-3 rounded-lg border bg-white p-2 text-left",
                st === "idle" ? "border-line opacity-70" : st === "active" || st === "waiting" ? tone.ring : st === "failed" ? "border-debit" : "border-emerald-deep/40",
              )}
            >
              <span className={cn("grid size-8 place-items-center rounded-md", st === "idle" ? "bg-slate-100 text-slate-400" : tone.tile)}>
                <Icon className="size-4" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-ink">{n.label}</span>
                <span className="block truncate text-xs text-slate-500">{roleOf?.(n.id) ?? n.role}</span>
              </span>
              {st === "done" && <Check className="size-4 text-emerald-deep" aria-hidden />}
              {(st === "active" || st === "waiting") && (
                <span aria-hidden className={cn("size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent", tone.spin)} />
              )}
            </button>
          </li>
        );
      })}
    </ol>
  );
}
