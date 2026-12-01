"use client";

import { Ban, ClipboardList, Download, FileText, PenLine, Quote, Search, Shapes, Save, ShieldCheck, Stamp, Tags } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { AgentGraph, type AgentGraphNode } from "@/components/workflow/agent-graph";

/** The real pipeline, laid out as it runs: two tracks in parallel, a QA check, then your approval. */
const NODES: AgentGraphNode[] = [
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
  { id: "saved", label: "Saved", role: "doc entry and email draft", kind: "tool", icon: Save, x: 26, y: 109 },
  { id: "rejected", label: "Rejected", role: "nothing is saved", kind: "out", icon: Ban, x: 74, y: 109 },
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
  ["gate", "saved"],
  ["gate", "rejected"],
];
const STEPS: { active: string[]; caption: string }[] = [
  { active: ["collector"], caption: "Collecting new reviews from the Play Store and App Store" },
  { active: ["theme", "fee"], caption: "Finding themes and the most misread fee, in parallel" },
  { active: ["classifier", "fee"], caption: "Sorting every review into a theme" },
  { active: ["quote"], caption: "Picking real quotes, checked word for word" },
  { active: ["pulse", "explainer"], caption: "Writing the weekly pulse and the fee explainer" },
  { active: ["qa"], caption: "QA Critic checks both drafts" },
  { active: ["publisher"], caption: "Publisher prepares the doc entry and the email" },
  { active: ["gate"], caption: "Waiting for a person to approve or reject" },
  { active: ["saved"], caption: "Approved: saving to the Google Doc and Gmail drafts. A rejection saves nothing." },
  { active: [], caption: "Done. The doc entry and the email draft are saved." },
];
const STEP_MS = 1700;
const HOLD_MS = 2600;
const VIEW_H = 115;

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

  return (
    <figure className="m-0">
      <AgentGraph
        nodes={NODES}
        edges={EDGES}
        statusOf={(id) => (active.has(id) ? "active" : done.has(id) ? "done" : "idle")}
        animate={animate}
        viewH={VIEW_H}
      />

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
