"use client";

import { Play } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { RUN_BUSY_EVENT, RUN_IDLE_EVENT } from "@/components/playback-events";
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
  busy: busyAtLoad = false,
}: {
  isAdmin: boolean;
  compact?: boolean;
  lastCostUsd?: number;
  /** For visitors: the run to play. A fresh `play` value each click restarts the playback. */
  playRunId?: string;
  /** A real run is already in progress (admins), so another can't start. */
  busy?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState(busyAtLoad);
  useEffect(() => {
    const onBusy = () => setBusy(true);
    const onIdle = () => setBusy(false);
    window.addEventListener(RUN_BUSY_EVENT, onBusy);
    window.addEventListener(RUN_IDLE_EVENT, onIdle);
    return () => {
      window.removeEventListener(RUN_BUSY_EVENT, onBusy);
      window.removeEventListener(RUN_IDLE_EVENT, onIdle);
    };
  }, []);

  const start = () => {
    if (!isAdmin) {
      router.push(playRunId ? `/runs/${playRunId}?play=${Date.now()}` : "/run");
      return;
    }
    const cost = lastCostUsd && lastCostUsd > 0 ? `about $${lastCostUsd.toFixed(2)}` : "roughly $2";
    if (!window.confirm(`Analyze reviews now? This starts a new run that calls the LLM and costs ${cost}.`))
      return;
    startTransition(async () => {
      const res = await fetch("/api/runs", { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as { runId?: string; error?: string };
      if (!res.ok || !data.runId) {
        toast.error(data.error ?? "Could not start a run");
        return;
      }
      toast.success("Analysis started");
      router.push(`/runs/${data.runId}`);
    });
  };

  return (
    <button
      type="button"
      disabled={pending || busy}
      aria-busy={busy || undefined}
      onClick={start}
      className={cn(
        "inline-flex items-center gap-1.5 rounded bg-ink px-3.5 py-1.5 text-xs font-semibold text-white  transition hover:bg-[#24315a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
        !compact && "h-12 px-7 text-[15px]",
      )}
    >
      <Play className="size-4" aria-hidden />
      {pending ? "Starting…" : busy ? "Analyzing…" : "Analyze reviews"}
    </button>
  );
}
