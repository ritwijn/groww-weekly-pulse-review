"use client";

import { Ban, Check, FileText, Gavel, Loader2, Mail } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { APPROVAL_CONTINUE_EVENT, APPROVAL_REJECT_EVENT, recallPlay, rememberPlay } from "./playback-events";

type Stage = "pending" | "writing" | "saved" | "rejected";

const LINE_MS = 35;

/**
 * The approval step inside a run playback: shows exactly what the run appends to the Google Doc
 * and saves as a Gmail draft. Approving adds the run's pulse to the real Google Doc when it isn't
 * there yet (the server skips it otherwise); the email stays a preview.
 */
export function ApprovalDemo({
  docText,
  email,
  docUrl,
  playKey,
  runId,
}: {
  docText: string;
  email: { to: string[]; subject: string; body: string } | null;
  docUrl?: string | null;
  /** The visitor run this belongs to; if it was already approved in this tab, show it as saved. */
  playKey?: string;
  /** The run being approved, for adding its pulse to the Google Doc. */
  runId?: string;
}) {
  const [stage, setStage] = useState<Stage>("pending");
  // What happened in the real Google Doc after Approve.
  const [doc, setDoc] = useState<DocOutcome | null>(null);
  const [shown, setShown] = useState(0);
  const lines = docText.replaceAll("**", "").split("\n");

  // Read after mount (sessionStorage is browser-only), in a callback so it doesn't block the first render.
  useEffect(() => {
    const t = setTimeout(() => {
      if (recallPlay(playKey, "approved") === "1") {
        setStage("saved");
        const saved = recallPlay(playKey, "doc");
        if (saved) setDoc(JSON.parse(saved) as DocOutcome);
      } else if (recallPlay(playKey, "rejected") === "1") setStage("rejected");
    }, 0);
    return () => clearTimeout(t);
  }, [playKey]);

  // Approving continues the run.
  useEffect(() => {
    const onContinue = () => setStage("saved");
    window.addEventListener(APPROVAL_CONTINUE_EVENT, onContinue);
    return () => window.removeEventListener(APPROVAL_CONTINUE_EVENT, onContinue);
  }, []);

  // While writing, reveal the doc entry line by line, then mark both as saved and continue the run.
  useEffect(() => {
    if (stage !== "writing") return;
    if (shown < lines.length) {
      const t = setTimeout(() => setShown((n) => n + 1), LINE_MS);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => window.dispatchEvent(new Event(APPROVAL_CONTINUE_EVENT)), 600);
    return () => clearTimeout(t);
  }, [stage, shown, lines.length]);

  const visibleLines = stage === "writing" ? lines.slice(0, shown) : lines;
  const approvedNow = stage === "writing" || stage === "saved";
  const openUrl = docLink(doc) ?? docUrl ?? null;
  const approve = async () => {
    setStage("writing");
    if (!runId) return;
    setDoc({ status: "busy" });
    let outcome: DocOutcome;
    try {
      const res = await fetch(`/api/runs/${runId}/visitor-approve`, { method: "POST" });
      const data = (await res.json()) as { status?: string; url?: string | null; error?: string };
      outcome =
        data.status === "added" || data.status === "already"
          ? { status: data.status, url: data.url ?? null }
          : { status: "failed", message: data.error ?? "The Google Doc couldn't be updated." };
    } catch {
      outcome = { status: "failed", message: "The Google Doc couldn't be reached." };
    }
    setDoc(outcome);
    rememberPlay(playKey, "doc", JSON.stringify(outcome));
  };
  const reject = () => {
    setStage("rejected");
    window.dispatchEvent(new Event(APPROVAL_REJECT_EVENT));
  };

  return (
    <section
      aria-label="Approval"
      className="rounded-md border border-amber-200 bg-amber-50/40 p-6 shadow-card"
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span
            className={cn(
              "grid size-10 place-items-center rounded-md bg-gate text-amber-950",
              stage === "pending" && "gate-waiting",
            )}
          >
            <Gavel className="size-5" aria-hidden />
          </span>
          <div>
            <h2 className="font-heading text-lg font-semibold text-ink">Approval</h2>
            <p className="text-sm text-slate-600">
              {stage === "pending"
                ? "Approve to add this week’s entry to the Google Doc and save the email draft."
                : stage === "writing"
                  ? "Writing…"
                  : stage === "rejected"
                    ? "Rejected. Nothing was added to the Google Doc and no draft was saved."
                    : docMessage(doc)}
            </p>
          </div>
        </div>
        {stage === "pending" ? (
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={reject}
              className="inline-flex items-center gap-2 rounded border border-ink/25 bg-white px-5 py-2.5 text-sm font-semibold text-ink transition hover:border-ink"
            >
              <Ban className="size-4" aria-hidden /> Reject
            </button>
            <button
              type="button"
              onClick={approve}
              className="inline-flex items-center gap-2 rounded bg-ink px-5 py-2.5 text-sm font-semibold text-white  transition hover:bg-[#24315a]"
            >
              <Check className="size-4" aria-hidden /> Approve
            </button>
          </div>
        ) : stage === "rejected" ? (
          <span className="pop-in inline-flex items-center gap-2 rounded bg-ink px-3 py-1 text-sm font-semibold text-white">
            <Ban className="size-4" aria-hidden /> Rejected
          </span>
        ) : stage === "writing" ? (
          <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600">
            <Loader2 className="size-4 animate-spin" aria-hidden /> Saving
          </span>
        ) : (
          <span className="pop-in inline-flex items-center gap-2 rounded bg-emerald-50 px-3 py-1 text-sm font-semibold text-emerald-800 ring-1 ring-emerald-200">
            <Check className="size-4" aria-hidden /> Saved
          </span>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Google Doc */}
        <div className="relative overflow-hidden rounded-md bg-white shadow-raised ring-1 ring-line">
          {approvedNow && <ApprovedStamp label="for the Pulse Log" />}
          <div className="flex items-center justify-between gap-2 border-b border-line bg-slate-50 px-4 py-2.5">
            <p className="flex items-center gap-2 text-sm font-medium text-ink">
              <span className="grid size-6 place-items-center rounded bg-[#4285f4] text-white">
                <FileText className="size-3.5" aria-hidden />
              </span>
              Groww Pulse Log
              <span className="text-xs font-normal text-slate-500">Google Docs</span>
            </p>
            <StatusChip
              stage={stage}
              pending="Will append"
              done={
                doc?.status === "already"
                  ? "Already in the doc"
                  : doc?.status === "failed"
                    ? "Not added"
                    : "Appended"
              }
            />
          </div>
          <div className="max-h-[420px] overflow-y-auto bg-slate-100 p-4">
            <div className="mx-auto min-h-64 max-w-xl bg-white px-8 py-6 font-[Arial,sans-serif] text-[13px] leading-relaxed text-slate-800 shadow-sm">
              <div className="mb-4 space-y-1.5" aria-hidden>
                <div className="h-2 w-3/4 rounded bg-slate-100" />
                <div className="h-2 w-2/3 rounded bg-slate-100" />
              </div>
              <div
                className={cn(
                  "whitespace-pre-wrap rounded-sm transition-colors duration-500",
                  stage === "pending" && "border-l-2 border-dashed border-amber-400 pl-3 text-slate-500",
                  approvedNow && "border-l-2 border-emerald-400 bg-emerald-50/50 pl-3",
                  stage === "rejected" &&
                    "border-l-2 border-slate-300 pl-3 text-slate-400 line-through decoration-slate-300",
                )}
              >
                {visibleLines.map((line, i) => (
                  <p
                    key={i}
                    className={cn(
                      line.startsWith("Week of") && "text-base font-bold text-ink",
                      stage === "writing" && "animate-in fade-in duration-200",
                    )}
                  >
                    {line || " "}
                  </p>
                ))}
                {stage === "writing" && (
                  <span className="inline-block h-4 w-0.5 animate-pulse bg-ink align-middle" aria-hidden />
                )}
              </div>
            </div>
          </div>
          {stage === "saved" && openUrl && (
            <a
              href={openUrl}
              target="_blank"
              rel="noreferrer"
              className="block border-t border-line px-4 py-2.5 text-sm font-semibold text-agent-deep hover:bg-slate-50"
            >
              Open the Google Doc ↗
            </a>
          )}
        </div>

        {/* Gmail draft */}
        {email && (
          <div className="relative flex flex-col overflow-hidden rounded-md bg-white shadow-raised ring-1 ring-line">
            {approvedNow && <ApprovedStamp label="for the email draft" delayMs={260} />}
            <div className="flex items-center justify-between gap-2 bg-slate-800 px-4 py-2.5 text-sm text-white">
              <p className="flex items-center gap-2 font-medium">
                <Mail className="size-4" aria-hidden /> Draft
                <span className="text-xs font-normal text-slate-300">Gmail</span>
              </p>
              <StatusChip stage={stage} pending="Will save" done="Saved to Drafts" dark />
            </div>
            <dl className="divide-y divide-line border-b border-line text-sm">
              <div className="flex gap-3 px-4 py-2">
                <dt className="w-14 shrink-0 text-slate-500">To</dt>
                <dd className="min-w-0 truncate text-ink">{email.to.join(", ")}</dd>
              </div>
              <div className="flex gap-3 px-4 py-2">
                <dt className="w-14 shrink-0 text-slate-500">Subject</dt>
                <dd className="min-w-0 text-ink">{email.subject}</dd>
              </div>
            </dl>
            <div
              className={cn(
                "max-h-[420px] flex-1 overflow-y-auto overscroll-contain whitespace-pre-wrap px-4 py-3 text-[13px] leading-relaxed text-slate-700 transition-opacity duration-700",
                stage === "pending" ? "opacity-80" : stage === "rejected" ? "opacity-50" : "opacity-100",
              )}
            >
              {email.body
                .replaceAll("**", "")
                .replace(/^#{1,6} /gm, "")
                .replace(/^_(.*)_$/gm, "$1")}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

type DocOutcome =
  | { status: "busy" }
  | { status: "added" | "already"; url: string | null }
  | { status: "failed"; message: string };

const docLink = (d: DocOutcome | null) => (d && "url" in d ? d.url : null) ?? null;

function docMessage(d: DocOutcome | null): string {
  if (!d) return "Saved.";
  if (d.status === "busy") return "Adding this week’s entry to the Google Doc…";
  if (d.status === "added") return "Added this week’s entry to the Google Doc.";
  if (d.status === "already") return "This entry is already in the Google Doc, so nothing new was added.";
  return d.status === "failed" ? `${d.message} Nothing was added.` : "Saved.";
}

function StatusChip({
  stage,
  pending,
  done,
  dark,
}: {
  stage: Stage;
  pending: string;
  done: string;
  dark?: boolean;
}) {
  if (stage === "rejected")
    return (
      <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200">
        Not saved
      </span>
    );
  if (stage === "saved")
    return (
      <span className="pop-in inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 ring-1 ring-emerald-200">
        <Check className="size-3" aria-hidden /> {done}
      </span>
    );
  return (
    <span
      className={cn(
        "rounded px-2 py-0.5 text-[11px] font-semibold ring-1",
        dark ? "bg-slate-700 text-amber-200 ring-slate-600" : "bg-amber-50 text-amber-800 ring-amber-200",
      )}
    >
      {stage === "writing" ? "Saving…" : pending}
    </span>
  );
}

/** The rubber stamp that lands on an approved item, once. */
function ApprovedStamp({ label, delayMs = 0 }: { label: string; delayMs?: number }) {
  return (
    <div aria-hidden className="pointer-events-none absolute right-6 top-16 z-10 sm:right-10">
      <div
        className="stamp rounded-sm border-[3px] border-double border-stamp px-4 py-1.5 text-center text-stamp opacity-85 mix-blend-multiply"
        style={{ animationDelay: `${delayMs}ms` }}
      >
        <p className="font-heading text-[1.6rem] font-black leading-tight tracking-[0.14em]">APPROVED</p>
        <p className="text-[10px] font-semibold tracking-wide">{label}</p>
      </div>
    </div>
  );
}
