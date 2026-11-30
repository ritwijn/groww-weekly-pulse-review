"use client";

import { Play } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

/**
 * Run now. Admins start a real run (after a confirmation showing the last run's cost);
 * without the admin session it plays the latest stored run, so visitors never spend tokens.
 */
export function RunNowButton({
  isAdmin,
  compact,
  lastCostUsd,
  playRunId,
}: {
  isAdmin: boolean;
  compact?: boolean;
  lastCostUsd?: number;
  /** For visitors: the run to play. A fresh `play` value each click restarts the playback. */
  playRunId?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const start = () => {
    if (!isAdmin) {
      router.push(playRunId ? `/runs/${playRunId}?play=${Date.now()}` : "/run");
      return;
    }
    const cost = lastCostUsd && lastCostUsd > 0 ? `about $${lastCostUsd.toFixed(2)}` : "roughly $2";
    if (!window.confirm(`Start a new run? It calls the LLM and costs ${cost}.`)) return;
    startTransition(async () => {
      const res = await fetch("/api/runs", { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as { runId?: string; error?: string };
      if (!res.ok || !data.runId) {
        toast.error(data.error ?? "Could not start a run");
        return;
      }
      toast.success("Run started");
      router.push(`/runs/${data.runId}`);
    });
  };

  return (
    <button
      type="button"
      disabled={pending}
      onClick={start}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full bg-emerald-brand px-3.5 py-1.5 text-xs font-semibold text-ink shadow-sm transition hover:shadow-[0_0_0_3px_rgba(0,208,156,0.2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
        !compact && "h-12 w-full flex-1 justify-center px-6 text-[15px]",
      )}
    >
      <Play className="size-4" aria-hidden />
      {pending ? "Starting…" : "Run now"}
    </button>
  );
}
