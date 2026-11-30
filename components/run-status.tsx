import { describeRun, type ProposalStatusName, type RunStateName, toneClass } from "@/lib/ui/status";
import { cn } from "@/lib/utils";

export function RunStatus({
  state,
  error,
  sampleSize,
  doc,
  email,
  trigger,
  className,
}: {
  state: RunStateName;
  error?: string | null;
  sampleSize?: number | null;
  doc?: ProposalStatusName | string;
  email?: ProposalStatusName | string;
  trigger?: "cron" | "manual" | "local";
  className?: string;
}) {
  const d = describeRun(state, {
    error,
    sampleSize,
    doc: doc as ProposalStatusName | undefined,
    email: email as ProposalStatusName | undefined,
    trigger,
  });
  return (
    <div className={cn("rounded-lg px-3 py-2 text-sm ring-1", toneClass[d.tone], className)} title={`State: ${state}`}>
      <p className="font-medium">{d.headline}</p>
      {d.detail && <p className="mt-1 text-xs opacity-80">{d.detail}</p>}
    </div>
  );
}
