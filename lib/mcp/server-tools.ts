import { and, eq } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { docEntries, emailDrafts } from "@/lib/db/schema";
import {
  appendToGoogleDoc,
  createGmailDraft,
  readGoogleDocText,
  type GoogleResult,
} from "@/lib/google/client";
import type { AppendToDocArgs, CreateEmailDraftArgs } from "./contracts";
import { docEntryText, docHasEntry } from "./doc-text";

export { docEntryText };

export class DuplicateWeekError extends Error {
  constructor(week: string) {
    super(
      `The Pulse Log already has an entry for the week of ${week}. Approve again with "append anyway" to add a second one.`,
    );
    this.name = "DuplicateWeekError";
  }
}

/** Appends one entry to the Pulse Log (append-only; never updates or deletes) [MCP-3, MCP-4]. */
/** Google is a mirror: its failure is reported in the result but never undoes the in-app write. */
function googleFields(prefix: "google_doc" | "gmail_draft", r: GoogleResult) {
  if (r.ok) return { [`${prefix}_url`]: r.url };
  if ("skipped" in r) return {};
  return { [`${prefix}_error`]: r.error };
}

type AppendToDocResult = {
  entry_id: string;
  url: string;
  google_doc_url?: string;
  google_doc_error?: string;
  already_in_doc?: boolean;
};

export async function appendToDoc(db: Db, args: AppendToDocArgs): Promise<AppendToDocResult> {
  // This run already has a Pulse Log entry: don't add a second one, but make sure the Google Doc
  // still holds it (someone may have cleared the Doc). Re-mirror it only if it's missing there.
  if (args.run_id) {
    const [existing] = await db
      .select({ id: docEntries.id })
      .from(docEntries)
      .where(eq(docEntries.runId, args.run_id))
      .limit(1);
    if (existing) return resyncGoogleDoc(db, existing.id, args);
  }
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
  if (google.ok)
    await db.update(docEntries).set({ externalUrl: google.url }).where(eq(docEntries.id, row.id));
  return { entry_id: row.id, url: `/pulse-log#week-${args.date}`, ...googleFields("google_doc", google) };
}

async function resyncGoogleDoc(db: Db, entryId: string, args: AppendToDocArgs): Promise<AppendToDocResult> {
  const base = { entry_id: entryId, url: `/pulse-log#week-${args.date}` };
  const doc = await readGoogleDocText();
  if (!doc.ok)
    return { ...base, already_in_doc: true, ...("skipped" in doc ? {} : { google_doc_error: doc.error }) };
  if (docHasEntry(doc.text, args)) {
    const [row] = await db
      .select({ url: docEntries.externalUrl })
      .from(docEntries)
      .where(eq(docEntries.id, entryId));
    return { ...base, already_in_doc: true, ...(row?.url ? { google_doc_url: row.url } : {}) };
  }
  const google = await appendToGoogleDoc(docEntryText(args));
  if (google.ok)
    await db.update(docEntries).set({ externalUrl: google.url }).where(eq(docEntries.id, entryId));
  return { ...base, ...googleFields("google_doc", google) };
}

/** Saves an email draft. Drafts have no "sent" state and nothing here can send [MCP-5, MCP-6]. */
export async function createEmailDraft(
  db: Db,
  args: CreateEmailDraftArgs,
): Promise<{
  draft_id: string;
  url: string;
  status: "draft";
  gmail_draft_url?: string;
  gmail_draft_error?: string;
}> {
  const [row] = await db
    .insert(emailDrafts)
    .values({
      runId: args.run_id ?? null,
      to: args.to,
      subject: args.subject,
      bodyMarkdown: args.body_markdown,
    })
    .returning({ id: emailDrafts.id });
  const google = await createGmailDraft(args.to, args.subject, args.body_markdown);
  if (google.ok)
    await db.update(emailDrafts).set({ externalUrl: google.url }).where(eq(emailDrafts.id, row.id));
  return {
    draft_id: row.id,
    url: `/drafts/${row.id}`,
    status: "draft",
    ...googleFields("gmail_draft", google),
  };
}
