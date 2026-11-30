"use client";

import { Check, CheckCircle2, FileText, Mail, PencilLine, ShieldAlert, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useState, useTransition } from "react";
import { toast } from "sonner";
import { JsonBlock, Pill } from "@/components/kit";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export interface PanelProposal {
  id: string;
  version: number;
  status: string;
  sha256: string;
  payload: Record<string, unknown>;
  violations: { message: string }[];
}

export interface Guardrail {
  label: string;
  value: string;
  ok: boolean;
}

const statusPill: Record<string, { text: string; tone: "amber" | "emerald" | "red" | "slate" | "indigo" }> = {
  pending: { text: "Pending approval", tone: "amber" },
  approved: { text: "Approved · MCP call pending or failed", tone: "indigo" },
  executed: { text: "Done via MCP", tone: "emerald" },
  rejected: { text: "Rejected", tone: "red" },
  superseded: { text: "Replaced by an edit", tone: "slate" },
  failed: { text: "Failed", tone: "red" },
};

/**
 * One approval card per MCP action [AP-2..5, AP-8]. Buttons are enabled for admins only;
 * the server re-checks the session and the payload fingerprint on every request.
 */
export function ApprovalPanel({
  action,
  index,
  tool,
  target,
  proposal,
  confirmation,
  guardrails,
  duplicateWeek,
  isAdmin,
  preview,
  notice,
}: {
  action: "doc" | "email";
  index: number;
  tool: string;
  target: string;
  proposal: PanelProposal;
  confirmation: string;
  guardrails: Guardrail[];
  duplicateWeek?: boolean;
  isAdmin: boolean;
  preview: ReactNode;
  notice?: ReactNode;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [tab, setTab] = useState<"formatted" | "raw">("formatted");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(() => JSON.stringify(withoutRunId(proposal.payload), null, 2));
  const [error, setError] = useState<string | null>(null);
  const decidable = proposal.status === "pending" || proposal.status === "approved";
  const blocked = proposal.violations.length > 0;
  const pill = statusPill[proposal.status] ?? { text: proposal.status, tone: "slate" as const };
  const allPass = guardrails.every((g) => g.ok) && !blocked;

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
    <section aria-labelledby={`${action}-title`} className="overflow-hidden rounded-2xl border border-line bg-white shadow-card">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-line bg-slate-50/60 p-5">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-indigo-50 text-agent-deep ring-1 ring-indigo-100">
            {action === "doc" ? <FileText className="size-5" aria-hidden /> : <Mail className="size-5" aria-hidden />}
          </span>
          <div>
            <p className="flex flex-wrap items-center gap-2">
              <code className="font-mono text-sm font-medium text-agent-deep">{tool}</code>
              <Pill tone="indigo">MCP tool #{index}</Pill>
              <Pill tone={pill.tone} dot>
                {pill.text}
              </Pill>
            </p>
            <h2 id={`${action}-title`} className="mt-1 font-heading text-lg font-semibold text-ink">
              Target: {target}
            </h2>
          </div>
        </div>
        <p className="rounded-lg bg-white px-3 py-1.5 font-mono text-[11px] text-slate-600 ring-1 ring-line">
          Streamable HTTP · <span className="text-agent-deep">/api/mcp</span> · v{proposal.version} · <span title={proposal.sha256}>sha {proposal.sha256.slice(0, 10)}…</span>
        </p>
      </header>

      <div className="space-y-4 p-5">
        {notice}
        <div className="flex gap-2 rounded-xl bg-indigo-50/70 p-4 ring-1 ring-indigo-100">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-deep" aria-hidden />
          <p className="text-sm text-ink">
            <span className="font-semibold text-emerald-800">Confirmation contract: </span>
            &ldquo;{confirmation}&rdquo;
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 p-3 ring-1 ring-line">
          <span className="mr-1 text-xs font-semibold text-ink">{allPass ? "All checks passed" : "Checks"}</span>
          {guardrails.map((g) => (
            <span key={g.label} className={cn("rounded-md px-2 py-1 font-mono text-[11px] ring-1", g.ok ? "bg-white text-slate-700 ring-line" : "bg-red-50 text-red-700 ring-red-200")}>
              {g.label}: <span className={g.ok ? "font-medium text-emerald-700" : "font-medium"}>{g.value}</span>
            </span>
          ))}
        </div>

        <div className="rounded-xl ring-1 ring-line">
          <div className="flex items-center justify-between border-b border-line px-3 py-2">
            <div className="flex rounded-lg bg-slate-100 p-0.5 text-xs" role="tablist" aria-label="Payload view">
              {(["formatted", "raw"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={tab === t}
                  onClick={() => setTab(t)}
                  className={cn("rounded-md px-3 py-1 font-semibold", tab === t ? "bg-white text-ink shadow-sm" : "text-slate-500")}
                >
                  {t === "formatted" ? "Formatted view" : "Raw JSON payload"}
                </button>
              ))}
            </div>
            <span className="font-mono text-[11px] text-slate-500">exactly what MCP receives</span>
          </div>
          <div className="p-4">{tab === "formatted" ? preview : <JsonBlock value={proposal.payload} />}</div>
        </div>

        {blocked && (
          <div role="alert" className="flex gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-800 ring-1 ring-red-200">
            <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            Checks failing: {proposal.violations.map((v) => v.message).join("; ")}
          </div>
        )}

        {decidable && (
          <div className="border-t border-line pt-4">
            {!isAdmin && <p className="mb-3 text-xs text-slate-500">Read-only view: the admin passcode is required to approve, edit or reject.</p>}
            {editing ? (
              <div className="space-y-2">
                <label htmlFor={`${action}-edit`} className="text-xs text-slate-600">
                  Edit the JSON. Saving creates a new version, re-runs the checks, and needs a fresh approval.
                </label>
                <Textarea id={`${action}-edit`} value={draft} onChange={(e) => setDraft(e.target.value)} className="min-h-72 font-mono text-xs" />
                <div className="flex gap-2">
                  <button type="button" onClick={saveEdit} disabled={pending} className="rounded-lg bg-agent px-3.5 py-2 text-sm font-semibold text-white hover:bg-agent-deep disabled:opacity-50">
                    Save new version
                  </button>
                  <button type="button" onClick={() => setEditing(false)} disabled={pending} className="rounded-lg px-3.5 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-end gap-2">
                {proposal.status === "pending" && (
                  <>
                    <button
                      type="button"
                      onClick={reject}
                      disabled={!isAdmin || pending}
                      className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-semibold text-red-600 ring-1 ring-red-200 hover:bg-red-50 disabled:opacity-40"
                    >
                      <X className="size-4" aria-hidden /> Reject
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditing(true)}
                      disabled={!isAdmin || pending}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 px-3.5 py-2 text-sm font-semibold text-agent-deep ring-1 ring-indigo-100 hover:bg-indigo-100 disabled:opacity-40"
                    >
                      <PencilLine className="size-4" aria-hidden /> Edit
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={approve}
                  disabled={!isAdmin || pending || blocked}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-brand px-4 py-2 text-sm font-semibold text-ink shadow-sm hover:shadow-[0_0_0_3px_rgba(0,208,156,0.2)] disabled:opacity-40"
                >
                  <Check className="size-4" aria-hidden />
                  {proposal.status === "approved" ? "Retry MCP call" : action === "doc" ? "Approve & append via MCP" : "Approve & save draft via MCP"}
                </button>
              </div>
            )}
            {error && (
              <p role="alert" className="mt-2 text-sm text-red-600">
                {error}
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function withoutRunId(payload: Record<string, unknown>) {
  const { run_id, allow_duplicate, ...rest } = payload;
  void run_id;
  void allow_duplicate;
  return rest;
}
