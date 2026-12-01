"use client";

import { Check, ClipboardList, Download, FileText, Mail, PenLine, Quote, Search, Shapes, ShieldCheck, Stamp, Tags, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

type Kind = "tool" | "agent" | "gate" | "out";
interface FlowNode {
  id: string;
  label: string;
  role: string;
  kind: Kind;
  icon: LucideIcon;
  x: number; // centre, in viewBox units (0–100)
  y: number;
}

/** The real pipeline, laid out as it runs: two tracks in parallel, a QA check, then your approval. */
const NODES: FlowNode[] = [
  { id: "collector", label: "Collector", role: "fetches new reviews", kind: "tool", icon: Download, x: 50, y: 5 },
  { id: "theme", label: "Theme Analyst", role: "defines the themes", kind: "agent", icon: Shapes, x: 26, y: 18.5 },
  { id: "fee", label: "Fee Investigator", role: "finds the misread fee", kind: "agent", icon: Search, x: 74, y: 18.5 },
  { id: "classifier", label: "Classifier", role: "sorts every review", kind: "tool", icon: Tags, x: 26, y: 31 },
  { id: "quote", label: "Quote Curator", role: "picks real quotes", kind: "agent", icon: Quote, x: 26, y: 43.5 },
  { id: "pulse", label: "Pulse Writer", role: "writes the pulse", kind: "agent", icon: PenLine, x: 26, y: 57 },
  { id: "explainer", label: "Explainer Writer", role: "writes the explainer", kind: "agent", icon: FileText, x: 74, y: 57 },
  { id: "qa", label: "QA Critic", role: "checks both drafts", kind: "agent", icon: ShieldCheck, x: 50, y: 70.5 },
  { id: "publisher", label: "Publisher", role: "prepares two actions", kind: "agent", icon: ClipboardList, x: 50, y: 83 },
  { id: "gate", label: "Your approval", role: "nothing saves without it", kind: "gate", icon: Stamp, x: 50, y: 95.5 },
  { id: "doc", label: "Google Doc", role: "weekly entry", kind: "out", icon: FileText, x: 26, y: 109 },
  { id: "email", label: "Gmail draft", role: "never sent", kind: "out", icon: Mail, x: 74, y: 109 },
];
const EDGES: [string, string][] = [
  ["collector", "theme"],
  ["collector", "fee"],
  ["theme", "classifier"],
  ["classifier", "quote"],
  ["quote", "pulse"],
  ["fee", "explainer"],
  ["pulse", "qa"],
  ["explainer", "qa"],
  ["qa", "publisher"],
  ["publisher", "gate"],
  ["gate", "doc"],
  ["gate", "email"],
];
const STEPS: { active: string[]; caption: string }[] = [
  { active: ["collector"], caption: "Collecting new reviews from the Play Store and App Store" },
  { active: ["theme", "fee"], caption: "Finding themes and the most misread fee, in parallel" },
  { active: ["classifier", "fee"], caption: "Sorting every review into a theme" },
  { active: ["quote"], caption: "Picking real quotes, checked word for word" },
  { active: ["pulse", "explainer"], caption: "Writing the weekly pulse and the fee explainer" },
  { active: ["qa"], caption: "QA Critic checks both drafts" },
  { active: ["publisher"], caption: "Publisher prepares the doc entry and the email" },
  { active: ["gate"], caption: "Waiting for a person to approve" },
  { active: ["doc", "email"], caption: "Saving to the Google Doc and Gmail drafts" },
  { active: [], caption: "Done. The next run is on Monday." },
];
const STEP_MS = 1700;
const HOLD_MS = 2600;
const NODE_H = 7; // viewBox units: lines start and end at the node edges
const VIEW_H = 115;

const TONE: Record<Kind, { tile: string; ring: string; glow: string; line: string }> = {
  agent: { tile: "bg-agent/10 text-agent", ring: "border-agent", glow: "shadow-[0_0_0_4px_rgba(68,51,200,0.12),0_8px_20px_-8px_rgba(68,51,200,0.45)]", line: "#4433c8" },
  tool: { tile: "bg-emerald-deep/10 text-emerald-deep", ring: "border-emerald-deep", glow: "shadow-[0_0_0_4px_rgba(0,138,102,0.12),0_8px_20px_-8px_rgba(0,138,102,0.45)]", line: "#008a66" },
  gate: { tile: "bg-gate/15 text-gate-deep", ring: "border-gate", glow: "shadow-[0_0_0_4px_rgba(245,158,11,0.18),0_8px_20px_-8px_rgba(217,119,6,0.5)]", line: "#d97706" },
  out: { tile: "bg-ink/[0.07] text-ink", ring: "border-ink", glow: "shadow-[0_0_0_4px_rgba(22,33,61,0.1),0_8px_20px_-8px_rgba(22,33,61,0.4)]", line: "#16213d" },
};

const byId = new Map(NODES.map((n) => [n.id, n]));
const pathFor = (from: string, to: string) => {
  const a = byId.get(from)!;
  const b = byId.get(to)!;
  const y1 = a.y + NODE_H / 2;
  const y2 = b.y - NODE_H / 2;
  const mid = (y1 + y2) / 2;
  return `M ${a.x} ${y1} C ${a.x} ${mid}, ${b.x} ${mid}, ${b.x} ${y2}`;
};

/** A looping preview of a run on the agent graph. Static (all done) for reduced motion. */
export function AgentFlowPreview() {
  const [step, setStep] = useState(0);
  const [animate, setAnimate] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setAnimate(!media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (!animate) return;
    const last = step === STEPS.length - 1;
    const t = setTimeout(() => setStep((i) => (i + 1) % STEPS.length), last ? HOLD_MS : STEP_MS);
    return () => clearTimeout(t);
  }, [animate, step]);

  const current = animate ? step : STEPS.length - 1;
  const active = new Set(STEPS[current].active);
  const done = new Set(STEPS.slice(0, current).flatMap((s) => s.active).filter((id) => !active.has(id)));
  const stateOf = (id: string) => (active.has(id) ? "active" : done.has(id) ? "done" : "idle");

  return (
    <figure className="m-0">
      <div className="relative w-full" style={{ aspectRatio: `100 / ${VIEW_H}` }}>
        <svg className="absolute inset-0 h-full w-full overflow-visible" viewBox={`0 0 100 ${VIEW_H}`} aria-hidden>
          <defs>
            <filter id="packet-glow" x="-200%" y="-200%" width="500%" height="500%">
              <feGaussianBlur stdDeviation="0.9" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          {EDGES.map(([from, to]) => {
            const d = pathFor(from, to);
            const into = stateOf(to);
            const target = byId.get(to)!;
            const color = into === "active" ? TONE[target.kind].line : into === "done" ? "#008a66" : "#cfd8cc";
            return (
              <g key={`${from}-${to}`}>
                <path
                  d={d}
                  fill="none"
                  stroke={color}
                  strokeWidth={into === "idle" ? 1.5 : 2}
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                  className="transition-[stroke] duration-500"
                />
                {/* A packet travels along the line into a working agent. */}
                {animate && into === "active" && (
                  <circle r="1.1" fill={color} filter="url(#packet-glow)">
                    <animateMotion dur="1.1s" repeatCount="indefinite" path={d} keyPoints="0;1" keyTimes="0;1" calcMode="spline" keySplines="0.45 0 0.55 1" />
                  </circle>
                )}
              </g>
            );
          })}
        </svg>

        {NODES.map((n) => {
          const st = stateOf(n.id);
          const tone = TONE[n.kind];
          const Icon = n.icon;
          return (
            <div
              key={n.id}
              className={cn(
                "absolute flex w-[11.5rem] -translate-x-1/2 -translate-y-1/2 items-center gap-2.5 overflow-hidden rounded-lg border bg-white py-1.5 pr-2.5 pl-1.5 transition-all duration-500",
                st === "idle" && "border-line opacity-70",
                st === "active" && cn(tone.ring, tone.glow, "scale-[1.04]"),
                st === "done" && "border-emerald-deep/40 shadow-[0_1px_0_rgba(22,33,61,0.05)]",
              )}
              style={{ left: `${n.x}%`, top: `${(n.y / VIEW_H) * 100}%` }}
            >
              <span className={cn("grid size-8 shrink-0 place-items-center rounded-md transition-colors duration-500", st === "idle" ? "bg-slate-100 text-slate-400" : tone.tile)}>
                <Icon className="size-4" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className={cn("block truncate text-[13px] font-semibold leading-tight", st === "idle" ? "text-slate-600" : "text-ink")}>{n.label}</span>
                <span className="block truncate text-[11px] leading-tight text-slate-500">{n.role}</span>
              </span>
              <span className="grid size-5 shrink-0 place-items-center">
                {st === "active" && (
                  <span
                    aria-hidden
                    className={cn(
                      "size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent",
                      n.kind === "gate" ? "text-gate-deep" : n.kind === "tool" ? "text-emerald-deep" : "text-agent",
                    )}
                  />
                )}
                {st === "done" && (
                  <span className="pop-in grid size-4 place-items-center rounded-full bg-emerald-deep text-white">
                    <Check className="size-2.5" strokeWidth={3} aria-hidden />
                  </span>
                )}
              </span>
              {st === "active" && <span aria-hidden className="node-shimmer absolute inset-x-0 bottom-0 h-0.5" style={{ ["--shimmer" as string]: tone.line }} />}
            </div>
          );
        })}
      </div>

      <figcaption className="mt-5 flex items-center gap-2.5 text-sm text-slate-700" aria-live="polite">
        <span className="relative flex size-2.5 shrink-0">
          {animate && current < STEPS.length - 1 && (
            <span aria-hidden className={cn("absolute inline-flex size-full animate-ping rounded-full opacity-60", STEPS[current].active.includes("gate") ? "bg-gate" : "bg-agent")} />
          )}
          <span
            aria-hidden
            className={cn(
              "relative inline-flex size-2.5 rounded-full",
              STEPS[current].active.includes("gate") ? "bg-gate" : current === STEPS.length - 1 ? "bg-emerald-deep" : "bg-agent",
            )}
          />
        </span>
        <span key={current} className="animate-in fade-in slide-in-from-bottom-1 duration-300">
          {STEPS[current].caption}
        </span>
      </figcaption>
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="size-2 rounded-sm bg-agent" /> AI agent
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="size-2 rounded-sm bg-emerald-deep" /> Code step
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="size-2 rounded-sm bg-gate" /> Your approval
        </span>
      </p>
    </figure>
  );
}
