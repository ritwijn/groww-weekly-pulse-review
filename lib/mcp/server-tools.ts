import { and, eq } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { docEntries, emailDrafts } from "@/lib/db/schema";
import { appendToGoogleDoc, createGmailDraft, type GoogleResult } from "@/lib/google/client";
import type { AppendToDocArgs, CreateEmailDraftArgs } from "./contracts";

export class DuplicateWeekError extends Error {
  constructor(week: string) {
    super(`The Pulse Log already has an entry for the week of ${week}. Approve again with "append anyway" to add a second one.`);
    this.name = "DuplicateWeekError";
  }
}

/** Appends one entry to the Pulse Log (append-only; never updates or deletes) [MCP-3, MCP-4]. */
/** The Pulse Log entry as plain text, for the Google Doc. */
export function docEntryText(args: AppendToDocArgs): string {
  return [
    "",
    `Week of ${args.date}`,
    "",
    args.weekly_pulse.replace(/^# .*\n+/, ""),
    "",
    `Fee issue: ${args.identified_fee_issue}`,
    ...args.explanation_bullets.map((b) => `• ${b}`),
    "",
    "Sources:",
    ...args.source_links,
    "",
    "────────────────────────",
    "",
  ].join("\n");
}

/** Google is a mirror: its failure is reported in the result but never undoes the in-app write. */
function googleFields(prefix: "google_doc" | "gmail_draft", r: GoogleResult) {
  if (r.ok) return { [`${prefix}_url`]: r.url };
  if ("skipped" in r) return {};
  return { [`${prefix}_error`]: r.error };
}

export async function appendToDoc(db: Db, args: AppendToDocArgs): Promise<{ entry_id: string; url: string; google_doc_url?: string; google_doc_error?: string }> {
  if (!args.allow_duplicate) {
    const existing = await db
      .select({ id: docEntries.id })
      .from(docEntries)
      .where(and(eq(docEntries.weekOf, args.date), eq(docEntries.allowDuplicate, false)));
    if (existing.length) throw new DuplicateWeekError(args.date);
  }
  const { run_id, allow_duplicate, ...entry } = args;
  const [row] = await db
    .insert(docEntries)
    .values({ weekOf: args.date, runId: run_id ?? null, entry, allowDuplicate: allow_duplicate ?? false })
    .returning({ id: docEntries.id });
  const google = await appendToGoogleDoc(docEntryText(args));
  if (google.ok) await db.update(docEntries).set({ externalUrl: google.url }).where(eq(docEntries.id, row.id));
  return { entry_id: row.id, url: `/pulse-log#week-${args.date}`, ...googleFields("google_doc", google) };
}

/** Saves an email draft. Drafts have no "sent" state and nothing here can send [MCP-5, MCP-6]. */
export async function createEmailDraft(
  db: Db,
  args: CreateEmailDraftArgs,
): Promise<{ draft_id: string; url: string; status: "draft"; gmail_draft_url?: string; gmail_draft_error?: string }> {
  const [row] = await db
    .insert(emailDrafts)
    .values({ runId: args.run_id ?? null, to: args.to, subject: args.subject, bodyMarkdown: args.body_markdown })
    .returning({ id: emailDrafts.id });
  const google = await createGmailDraft(args.to, args.subject, args.body_markdown);
  if (google.ok) await db.update(emailDrafts).set({ externalUrl: google.url }).where(eq(emailDrafts.id, row.id));
  return { draft_id: row.id, url: `/drafts/${row.id}`, status: "draft", ...googleFields("gmail_draft", google) };
}
