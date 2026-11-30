import { Check, X } from "lucide-react";
import { Fragment } from "react";
import { cn } from "@/lib/utils";

export type StepState = "done" | "active" | "waiting" | "failed" | "todo";
export interface WeekStep {
  title: string;
  detail: string;
  state: StepState;
}

export const STEP_TITLES = ["Collect reviews", "Find themes", "Write the update", "Approve & save"];
export const STEP_INTROS = [
  "Fetch new Play Store and App Store reviews.",
  "Group complaints, requests and fee questions into themes.",
  "Draft the weekly pulse and the fee explainer.",
  "Approve the doc entry and the email draft.",
];

/** Four steps as numbered circles joined by a line, with the current step spelled out below. */
export function WeekSteps({ steps, className, compact }: { steps: WeekStep[]; className?: string; compact?: boolean }) {
  const allDone = steps.every((s) => s.state === "done");
  const focus = allDone ? steps.length - 1 : Math.max(0, steps.findIndex((s) => s.state !== "done"));
  const current = steps[focus];
  return (
    <div
      className={cn(
        "mx-auto w-full max-w-2xl bg-white shadow-card ring-1 ring-black/[0.06]",
        compact ? "flex items-center gap-5 rounded-full px-4 py-2.5 sm:px-6" : "rounded-[28px] px-6 py-6 sm:px-10",
        className,
      )}
    >
      <ol className={cn("flex items-center", compact && "w-56 shrink-0")} aria-label="Steps">
        {steps.map((s, i) => (
          <Fragment key={s.title}>
            {i > 0 && (
              <li aria-hidden className={cn(compact ? "mx-1" : "mx-2", "h-0.5 flex-1 rounded-full transition-colors duration-500", steps[i - 1].state === "done" ? "bg-emerald-deep" : "bg-slate-200")} />
            )}
            <li aria-label={`${s.title}: ${s.state === "todo" ? "not started" : s.state}`}>
              <span
                className={cn(
                  "grid place-items-center rounded-full font-semibold transition-all duration-300",
                  compact ? "size-7 text-xs" : "size-9 text-sm",
                  s.state === "done" && "bg-emerald-100 text-emerald-800",
                  s.state === "active" && "bg-emerald-deep text-white shadow-[0_0_0_5px_rgba(0,179,134,0.18)]",
                  s.state === "waiting" && "gate-waiting bg-gate text-amber-950",
                  s.state === "failed" && "bg-red-100 text-red-700",
                  s.state === "todo" && (i === focus ? "bg-emerald-deep text-white shadow-[0_0_0_5px_rgba(0,179,134,0.18)]" : "bg-white text-slate-500 ring-1 ring-slate-300"),
                )}
              >
                {s.state === "done" ? <Check className="pop-in size-4" aria-hidden /> : s.state === "failed" ? <X className="size-4" aria-hidden /> : i + 1}
              </span>
            </li>
          </Fragment>
        ))}
      </ol>
      <div className={cn(compact ? "min-w-0 text-left" : "mt-5 text-center")} aria-live="polite">
        <p className={cn("text-[11px] font-semibold uppercase tracking-[0.08em]", current.state === "waiting" ? "text-gate-deep" : current.state === "failed" ? "text-red-700" : "text-emerald-deep")}>
          {allDone ? "All done" : `Step ${focus + 1} of ${steps.length}`}
        </p>
        <p key={current.title} className={cn("font-heading font-semibold text-ink animate-in fade-in duration-300", compact ? "truncate text-[15px]" : "mt-1 text-lg")}>
          {current.title}
        </p>
        {!compact && <p className="mt-0.5 text-sm text-slate-600">{current.detail}</p>}
      </div>
    </div>
  );
}
