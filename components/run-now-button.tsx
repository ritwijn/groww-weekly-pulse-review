"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export function RunNowButton({ isAdmin }: { isAdmin: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        disabled={!isAdmin || pending}
        onClick={() =>
          startTransition(async () => {
            const res = await fetch("/api/runs", { method: "POST" });
            const data = (await res.json().catch(() => ({}))) as { runId?: string; error?: string };
            if (!res.ok || !data.runId) {
              toast.error(data.error ?? "Could not start a run");
              return;
            }
            toast.success("Run started");
            router.push(`/runs/${data.runId}`);
          })
        }
      >
        {pending ? "Starting…" : "Run now"}
      </Button>
      {!isAdmin && <span className="text-xs text-muted-foreground">Admin passcode required</span>}
    </div>
  );
}
