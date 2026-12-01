"use client";

import { Check } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

type Kind = "tool" | "agent" | "gate" | "out";
interface FlowNode {
  id: string;
  label: string;
  kind: Kind;
  x: number; // centre, in viewBox units (0–100)
  y: number;
}

/** The real pipeline, laid out as it runs: two tracks in parallel, a QA check, then your approval. */
const NODES: FlowNode[] = [
  { id: "collector", label: "Collector", kind: "tool", x: 50, y: 5 },
  { id: "theme", label: "Theme Analyst", kind: "agent", x: 26, y: 18 },
  { id: "fee", label: "Fee Investigator", kind: "agent", x: 74, y: 18 },
  { id: "classifier", label: "Classifier", kind: "tool", x: 26, y: 29 },
  { id: "quote", label: "Quote Curator", kind: "agent", x: 26, y: 40 },
  { id: "pulse", label: "Pulse Writer", kind: "agent", x: 26, y: 53 },
  { id: "explainer", label: "Explainer Writer", kind: "agent", x: 74, y: 53 },
  { id: "qa", label: "QA Critic", kind: "agent", x: 50, y: 65 },
  { id: "publisher", label: "Publisher", kind: "agent", x: 50, y: 76 },
  { id: "gate", label: "Your approval", kind: "gate", x: 50, y: 87 },
  { id: "doc", label: "Google Doc", kind: "out", x: 26, y: 99 },
  { id: "email", label: "Gmail draft", kind: "out", x: 74, y: 99 },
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
const STEP_MS = 1500;
const HOLD_MS = 2400;
const NODE_H = 6; // in viewBox units, used to start and end lines at the node edges
const VIEW_H = 106;

const byId = new Map(NODES.map((n) => [n.id, n]));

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
        <svg className="absolute inset-0 h-full w-full" viewBox={`0 0 100 ${VIEW_H}`} preserveAspectRatio="none" aria-hidden>
          {EDGES.map(([from, to]) => {
            const a = byId.get(from)!;
            const b = byId.get(to)!;
            const y1 = a.y + NODE_H / 2;
            const y2 = b.y - NODE_H / 2;
            const mid = (y1 + y2) / 2;
            const into = stateOf(to);
            const color = into === "active" ? (b.kind === "gate" ? "#d97706" : "#4433c8") : into === "done" ? "#008a66" : "#c3ccc0";
            return (
              <path
                key={`${from}-${to}`}
                d={`M ${a.x} ${y1} C ${a.x} ${mid}, ${b.x} ${mid}, ${b.x} ${y2}`}
                fill="none"
                stroke={color}
                strokeWidth={2}
                vectorEffect="non-scaling-stroke"
                className={cn("transition-[stroke] duration-500", into === "active" ? "connector-flow" : into === "idle" ? "[stroke-dasharray:4_4]" : "")}
              />
            );
          })}
        </svg>
        {NODES.map((n) => {
          const st = stateOf(n.id);
          return (
            <div
              key={n.id}
              className={cn(
                "absolute flex min-w-[9.5rem] -translate-x-1/2 -translate-y-1/2 items-center justify-between gap-2 rounded border bg-white px-2.5 py-1.5 text-[13px] font-semibold whitespace-nowrap transition-all duration-500",
                st === "idle" && "border-dashed border-slate-300 text-slate-500",
                st === "active" && (n.kind === "gate" ? "gate-waiting border-gate text-ink" : "node-running border-agent text-ink"),
                st === "done" && "border-emerald-deep/50 text-ink",
              )}
              style={{ left: `${n.x}%`, top: `${(n.y / VIEW_H) * 100}%` }}
            >
              <span className="flex items-center gap-2">
                <span
                  aria-hidden
                  className={cn(
                    "size-2 shrink-0",
                    n.kind === "agent" ? "bg-agent" : n.kind === "gate" ? "bg-gate" : n.kind === "out" ? "bg-ink" : "bg-emerald-deep",
                    st === "idle" && "opacity-40",
                  )}
                />
                {n.label}
              </span>
              {st === "done" && <Check className="pop-in size-3.5 text-emerald-deep" aria-hidden />}
            </div>
          );
        })}
      </div>
      <figcaption className="mt-4 flex items-center gap-2 text-sm text-slate-700" aria-live="polite">
        <span aria-hidden className={cn("size-2 shrink-0", STEPS[current].active.includes("gate") ? "bg-gate" : current === STEPS.length - 1 ? "bg-emerald-deep" : "bg-agent animate-pulse")} />
        {STEPS[current].caption}
      </figcaption>
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="size-2 bg-agent" /> AI agent
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="size-2 bg-emerald-deep" /> Code step
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="size-2 bg-gate" /> Your approval
        </span>
      </p>
    </figure>
  );
}
