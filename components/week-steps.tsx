import { Check, FileSearch, Gavel, PenLine, Shapes, X } from "lucide-react";
import { cn } from "@/lib/utils";

export type StepState = "done" | "active" | "waiting" | "failed" | "todo";
export interface WeekStep {
  title: string;
  detail: string;
  state: StepState;
}

export const STEP_TITLES = ["Collect reviews", "Find themes", "Write the update", "Approve & save"];
export const STEP_SHORT = ["Collect", "Themes", "Write", "Approve"];
/** Who works in each stage: the agent team is what makes this app different, so it's named. */
export const STEP_INTROS = [
  "Collector · Play Store + App Store",
  "Theme Analyst · Classifier · Fee Investigator · Quote Curator",
  "Pulse Writer · Explainer Writer · QA Critic",
  "Publisher · human approval · MCP",
];
const ICONS = [FileSearch, Shapes, PenLine, Gavel];

const dot: Record<StepState, string> = {
  done: "bg-emerald-deep text-white",
  active: "bg-agent text-white node-running",
  waiting: "bg-gate text-amber-950 gate-waiting",
  failed: "bg-red-500 text-white",
  todo: "bg-slate-100 text-slate-500",
};

/** The four stages as a vertical list, each with the agents that work in it. */
export function StageList({ steps, className }: { steps: WeekStep[]; className?: string }) {
  return (
    <ol className={cn("relative space-y-1", className)} aria-label="Stages">
      {steps.map((s, i) => {
        const Icon = ICONS[i];
        return (
          <li
            key={s.title}
            className={cn("relative flex items-start gap-4 rounded-2xl px-3 py-3 transition-colors duration-300", s.state === "active" && "bg-indigo-50/60", s.state === "waiting" && "bg-amber-50/70")}
          >
            {i < steps.length - 1 && (
              <span aria-hidden className="absolute top-12 left-[1.95rem] h-[calc(100%-2rem)] w-0.5 overflow-hidden rounded-full bg-slate-200">
                <span className={cn("block w-full rounded-full bg-emerald-deep transition-[height] duration-500 ease-out", s.state === "done" ? "h-full" : "h-0")} />
              </span>
            )}
            <span className={cn("relative z-10 grid size-9 shrink-0 place-items-center rounded-full transition-colors duration-300", dot[s.state])}>
              {s.state === "done" ? <Check className="pop-in size-4" aria-hidden /> : s.state === "failed" ? <X className="size-4" aria-hidden /> : <Icon className="size-4" aria-hidden />}
            </span>
            <div className="min-w-0 pt-0.5">
              <p className={cn("text-[15px] font-semibold transition-colors", s.state === "todo" ? "text-slate-700" : "text-ink")}>{s.title}</p>
              <p className="mt-0.5 text-[13px] leading-snug text-slate-500">{s.detail}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

const fill: Record<StepState, string> = {
  done: "w-full bg-emerald-deep",
  active: "w-1/2 bg-agent animate-pulse",
  waiting: "w-full bg-gate animate-pulse",
  failed: "w-full bg-red-500",
  todo: "w-0",
};

/** The four stages as a segmented progress bar, for following a run. */
export function StageBar({ steps, className }: { steps: WeekStep[]; className?: string }) {
  return (
    <ol className={cn("grid grid-cols-4 gap-2", className)} aria-label="Progress">
      {steps.map((s, i) => (
        <li key={s.title} aria-label={`${s.title}: ${s.state === "todo" ? "not started" : s.state}`}>
          <div className="h-1.5 overflow-hidden rounded-full bg-slate-200">
            <div className={cn("h-full rounded-full transition-all duration-700", fill[s.state])} />
          </div>
          <p
            className={cn(
              "mt-1.5 text-xs font-semibold transition-colors",
              s.state === "todo" ? "text-slate-400" : s.state === "waiting" ? "text-gate-deep" : s.state === "active" ? "text-agent-deep" : "text-ink",
            )}
          >
            {STEP_SHORT[i]}
            {s.state === "waiting" && <span className="font-normal"> · waiting</span>}
          </p>
        </li>
      ))}
    </ol>
  );
}
