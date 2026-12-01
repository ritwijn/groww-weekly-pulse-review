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
  "Collector, from the Play Store and App Store",
  "Theme Analyst, Classifier, Fee Investigator, Quote Curator",
  "Pulse Writer, Explainer Writer, QA Critic",
  "Publisher, then your approval before anything is saved",
];

const marker: Record<StepState, string> = {
  done: "bg-emerald-deep",
  active: "bg-agent animate-pulse",
  waiting: "bg-gate animate-pulse",
  failed: "bg-debit",
  todo: "bg-transparent ring-1 ring-inset ring-slate-400",
};
const statusText: Record<StepState, string> = { done: "Done", active: "Working", waiting: "Waiting for approval", failed: "Stopped", todo: "" };

/** The four stages as ruled rows: number, stage, who works on it, and its state. */
export function StageList({ steps, className }: { steps: WeekStep[]; className?: string }) {
  return (
    <ol className={cn("divide-y divide-line", className)} aria-label="Stages">
      {steps.map((s, i) => (
        <li key={s.title} className={cn("grid grid-cols-[2.25rem_minmax(0,1fr)_auto] items-baseline gap-x-3 py-4 transition-colors duration-300", s.state === "active" && "bg-agent/[0.04]")}>
          <span className={cn("font-figure text-2xl leading-none", s.state === "todo" ? "text-slate-400" : "text-ink")}>{i + 1}</span>
          <div className="min-w-0">
            <p className="font-heading text-base font-bold text-ink">{s.title}</p>
            <p className="mt-0.5 text-sm text-slate-600">{s.detail}</p>
          </div>
          <span className="flex items-center gap-2 text-xs font-medium text-slate-600">
            {statusText[s.state] && <span className="hidden sm:inline">{statusText[s.state]}</span>}
            <span aria-hidden className={cn("size-3 transition-colors duration-300", marker[s.state])} />
          </span>
        </li>
      ))}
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
          <div className="h-1.5 overflow-hidden bg-slate-200">
            <div className={cn("h-full transition-all duration-700", fill[s.state])} />
          </div>
          <p
            className={cn(
              "mt-1.5 text-xs font-semibold transition-colors",
              s.state === "todo" ? "text-slate-400" : s.state === "waiting" ? "text-gate-deep" : s.state === "active" ? "text-agent-deep" : "text-ink",
            )}
          >
            {STEP_SHORT[i]}
            {s.state === "waiting" && <span className="font-normal">, waiting</span>}
          </p>
        </li>
      ))}
    </ol>
  );
}
