import { Check, X } from "lucide-react";
import { cn } from "@/lib/utils";

export type StepState = "done" | "active" | "waiting" | "failed" | "todo";
export interface WeekStep {
  title: string;
  detail: string;
  state: StepState;
}

/** The week's run as four plain steps, one line each. */
export function WeekSteps({ steps }: { steps: WeekStep[] }) {
  return (
    <ol className="grid gap-6 sm:grid-cols-4 sm:gap-0">
      {steps.map((s, i) => (
        <li key={s.title} className="relative flex flex-col items-center text-center">
          {i > 0 && (
            <span
              aria-hidden
              className={cn("absolute top-5 hidden h-0.5 sm:block", steps[i - 1].state === "done" ? "bg-emerald-deep" : "bg-slate-200")}
              style={{ left: "calc(-50% + 1.5rem)", width: "calc(100% - 3rem)" }}
            />
          )}
          <span
            className={cn(
              "relative z-10 grid size-10 place-items-center rounded-full text-sm font-semibold ring-1 transition",
              s.state === "done" && "bg-emerald-100 text-emerald-800 ring-emerald-200",
              s.state === "active" && "node-running bg-agent text-white ring-agent",
              s.state === "waiting" && "gate-waiting bg-gate text-amber-950 ring-amber-300",
              s.state === "failed" && "bg-red-100 text-red-700 ring-red-200",
              s.state === "todo" && "bg-white text-slate-500 ring-slate-300",
            )}
          >
            {s.state === "done" ? <Check className="size-4" aria-hidden /> : s.state === "failed" ? <X className="size-4" aria-hidden /> : i + 1}
          </span>
          <p className="mt-3 text-sm font-semibold text-ink">{s.title}</p>
          <p className="mt-0.5 text-xs text-slate-500">{s.detail}</p>
        </li>
      ))}
    </ol>
  );
}
