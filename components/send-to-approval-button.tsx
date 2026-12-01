"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";

/** Sends a run that stopped at QA to approval. Shown to admins only when the server allows it. */
export function SendToApprovalButton({ runId }: { runId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const send = () => {
    if (!window.confirm("Send these drafts to approval? All automatic checks pass. The QA Critic's last suggestions weren't applied.")) return;
    startTransition(async () => {
      const res = await fetch(`/api/runs/${runId}/send-to-approval`, { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        toast.error(data.error ?? "Could not send to approval");
        return;
      }
      toast.success("Sent. The Publisher is preparing the two actions…");
      // The Publisher runs in the background; follow the run until it reaches approval (about 15 s).
      for (let i = 0; i < 30; i++) {
        await new Promise((r) => setTimeout(r, 2000));
        const poll = await fetch(`/api/runs/${runId}/events?after=999999`, { cache: "no-store" }).catch(() => null);
        const state = poll?.ok ? ((await poll.json()) as { state?: string }).state : undefined;
        if (state === "AWAITING_APPROVAL") {
          toast.success("Ready for approval");
          router.push(`/runs/${runId}/approve`);
          return;
        }
        if (state === "FAILED" || (state === "NEEDS_ATTENTION" && i > 5)) break;
      }
      router.refresh();
    });
  };
  return (
    <button
      type="button"
      onClick={send}
      disabled={pending}
      className="inline-flex items-center gap-2 rounded bg-ink px-4 py-2 text-sm font-semibold text-white hover:bg-[#24315a] disabled:opacity-50"
    >
      {pending ? "Preparing the actions…" : "Send to approval anyway"}
    </button>
  );
}
