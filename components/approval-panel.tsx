"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

export interface PanelProposal {
  id: string;
  version: number;
  status: string;
  sha256: string;
  payload: Record<string, unknown>;
  violations: { message: string }[];
}

const statusLabel: Record<string, string> = {
  pending: "Waiting for decision",
  approved: "Approved; MCP call pending or failed",
  executed: "Done via MCP",
  rejected: "Rejected",
  superseded: "Replaced by an edit",
  failed: "Failed",
};

/**
 * One approval panel per action [AP-2..5, AP-8]. Buttons are only enabled for admins;
 * the server re-checks the session and the payload fingerprint on every request.
 */
export function ApprovalPanel({
  action,
  tool,
  proposal,
  confirmation,
  duplicateWeek,
  isAdmin,
  preview,
}: {
  action: "doc" | "email";
  tool: string;
  proposal: PanelProposal;
  confirmation: string;
  duplicateWeek?: boolean;
  isAdmin: boolean;
  preview: React.ReactNode;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(() => JSON.stringify(withoutRunId(proposal.payload), null, 2));
  const [error, setError] = useState<string | null>(null);
  const decidable = proposal.status === "pending" || proposal.status === "approved";
  const blocked = proposal.violations.length > 0;

  const post = (url: string, body: unknown, done: string) =>
    startTransition(async () => {
      setError(null);
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Request failed");
        return;
      }
      toast.success(done);
      setEditing(false);
      router.refresh();
    });

  const approve = () => {
    if (duplicateWeek && !window.confirm("The Pulse Log already has an entry for this week. Append a second one anyway?")) return;
    post(`/api/proposals/${proposal.id}/decision`, { decision: "approved", sha256: proposal.sha256, allowDuplicate: duplicateWeek || undefined }, "Approved. The MCP call runs in the workflow.");
  };
  const reject = () => post(`/api/proposals/${proposal.id}/decision`, { decision: "rejected", sha256: proposal.sha256 }, "Rejected. No MCP call will be made.");
  const saveEdit = () => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(draft);
    } catch {
      setError("That isn't valid JSON.");
      return;
    }
    post(`/api/proposals/${proposal.id}/edit`, { payload: parsed }, "Saved as a new version. Review it and approve again.");
  };

  return (
    <section aria-labelledby={`${action}-title`} className="flex flex-col gap-4 rounded-xl border p-4">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id={`${action}-title`} className="font-heading text-base font-semibold">
            {action === "doc" ? "Append to Pulse Log" : "Create email draft"}
          </h2>
          <p className="text-xs text-muted-foreground">
            MCP tool <code className="font-mono">{tool}</code> · version {proposal.version}
          </p>
        </div>
        <Badge variant={proposal.status === "executed" ? "secondary" : proposal.status === "rejected" ? "destructive" : "outline"}>
          {statusLabel[proposal.status] ?? proposal.status}
        </Badge>
      </header>

      <div className="rounded-lg bg-muted/50 p-3">{preview}</div>

      <details>
        <summary className="cursor-pointer text-sm font-medium">Exact MCP arguments</summary>
        <pre className="mt-2 max-h-96 overflow-auto rounded-md bg-muted p-2 text-xs">{JSON.stringify(proposal.payload, null, 2)}</pre>
        <p className="mt-1 text-xs text-muted-foreground">
          Fingerprint (SHA-256): <span className="font-mono">{proposal.sha256}</span>
        </p>
      </details>

      {blocked && (
        <div role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-900 dark:bg-red-950 dark:text-red-200">
          Checks failing: {proposal.violations.map((v) => v.message).join("; ")}
        </div>
      )}

      {decidable && (
        <div className="space-y-3 border-t pt-4">
          <p className="text-sm font-medium">{confirmation}</p>
          {!isAdmin && <p className="text-xs text-muted-foreground">Read-only view: the admin passcode is required to approve, edit or reject.</p>}
          {editing ? (
            <div className="space-y-2">
              <label htmlFor={`${action}-edit`} className="text-xs text-muted-foreground">
                Edit the JSON. Saving creates a new version, re-runs the checks, and needs a fresh approval.
              </label>
              <Textarea id={`${action}-edit`} value={draft} onChange={(e) => setDraft(e.target.value)} className="min-h-72 font-mono text-xs" />
              <div className="flex gap-2">
                <Button onClick={saveEdit} disabled={pending}>
                  Save new version
                </Button>
                <Button variant="ghost" onClick={() => setEditing(false)} disabled={pending}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button onClick={approve} disabled={!isAdmin || pending || blocked}>
                {proposal.status === "approved" ? "Retry MCP call" : "Approve"}
              </Button>
              {proposal.status === "pending" && (
                <>
                  <Button variant="outline" onClick={() => setEditing(true)} disabled={!isAdmin || pending}>
                    Edit
                  </Button>
                  <Button variant="destructive" onClick={reject} disabled={!isAdmin || pending}>
                    Reject
                  </Button>
                </>
              )}
            </div>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

function withoutRunId(payload: Record<string, unknown>) {
  const { run_id, allow_duplicate, ...rest } = payload;
  void run_id;
  void allow_duplicate;
  return rest;
}
