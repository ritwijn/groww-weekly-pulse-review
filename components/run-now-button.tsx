"use client";

import { Play } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

export function RunNowButton({ isAdmin, compact, lastCostUsd }: { isAdmin: boolean; compact?: boolean; lastCostUsd?: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <div className={cn("flex flex-col items-end gap-1", compact && "gap-0")}>
      <button
        type="button"
        disabled={!isAdmin || pending}
        onClick={() => {
          const cost = lastCostUsd && lastCostUsd > 0 ? `about $${lastCostUsd.toFixed(2)}` : "roughly $2";
          if (!window.confirm(`Start a real run? It calls the LLM and costs ${cost}. Visitors should use "Watch a run" instead (free replay).`)) return;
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
        }}
        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-brand px-3.5 py-1.5 text-xs font-semibold text-ink shadow-sm transition hover:shadow-[0_0_0_3px_rgba(0,208,156,0.2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Play className="size-4" aria-hidden />
        {pending ? "Starting…" : "Run now (real)"}
      </button>
      {!isAdmin && !compact && <span className="text-xs text-slate-500">Admin passcode required</span>}
    </div>
  );
}
