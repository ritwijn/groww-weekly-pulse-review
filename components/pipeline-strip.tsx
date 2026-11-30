import { CheckCircle2, CircleDashed, Lock, Loader2, PauseCircle, XCircle } from "lucide-react";
import Link from "next/link";
import { type LiveEvent, NODES, type NodeStatus, nodeStates } from "@/components/workflow/graph-model";
import { cn } from "@/lib/utils";

const statusIcon: Record<NodeStatus, React.ReactNode> = {
  idle: <CircleDashed className="size-4 text-slate-300" aria-hidden />,
  running: <Loader2 className="size-4 animate-spin text-agent" aria-hidden />,
  waiting: <PauseCircle className="size-4 text-gate-deep" aria-hidden />,
  done: <CheckCircle2 className="size-4 text-emerald-deep" aria-hidden />,
  failed: <XCircle className="size-4 text-red-500" aria-hidden />,
};
const statusWord: Record<NodeStatus, string> = { idle: "Not started", running: "Running", waiting: "Waiting", done: "Done", failed: "Failed" };

/** Compact pipeline lifecycle strip (design: "Agent Pipeline Lifecycle"), folded from the run's events. */
export function PipelineStrip({ events, runId }: { events: LiveEvent[]; runId: string }) {
  const states = nodeStates(events);
  return (
    <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-6 2xl:grid-cols-11">
      {NODES.map((n, i) => {
        const s = states[n.id] ?? { status: "idle" as NodeStatus };
        const gate = n.kind === "Human gate";
        return (
          <li key={n.id}>
            <Link
              href={`/runs/${runId}`}
              className={cn(
                "block h-full rounded-xl border p-3 transition hover:shadow-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                gate && s.status === "waiting" ? "border-amber-200 bg-amber-50" : "border-line bg-white",
              )}
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] uppercase tracking-wide text-slate-500">{String(i + 1).padStart(2, "0")}</span>
                {gate && s.status !== "done" ? <Lock className="size-4 text-gate-deep" aria-hidden /> : statusIcon[s.status]}
              </div>
              <p className="mt-1.5 text-xs font-semibold leading-tight text-ink">{n.label}</p>
              <p className="mt-1 font-mono text-[10px] text-slate-500">{statusWord[s.status]}</p>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
