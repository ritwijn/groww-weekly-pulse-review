import { and, eq } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { docEntries, emailDrafts } from "@/lib/db/schema";
import type { AppendToDocArgs, CreateEmailDraftArgs } from "./contracts";

export class DuplicateWeekError extends Error {
  constructor(week: string) {
    super(`The Pulse Log already has an entry for the week of ${week}. Approve again with "append anyway" to add a second one.`);
    this.name = "DuplicateWeekError";
  }
}

/** Appends one entry to the Pulse Log (append-only; never updates or deletes) [MCP-3, MCP-4]. */
export async function appendToDoc(db: Db, args: AppendToDocArgs): Promise<{ entry_id: string; url: string }> {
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
  return { entry_id: row.id, url: `/pulse-log#week-${args.date}` };
}

/** Saves an email draft. Drafts have no "sent" state and nothing here can send [MCP-5, MCP-6]. */
export async function createEmailDraft(db: Db, args: CreateEmailDraftArgs): Promise<{ draft_id: string; url: string; status: "draft" }> {
  const [row] = await db
    .insert(emailDrafts)
    .values({ runId: args.run_id ?? null, to: args.to, subject: args.subject, bodyMarkdown: args.body_markdown })
    .returning({ id: emailDrafts.id });
  return { draft_id: row.id, url: `/drafts/${row.id}`, status: "draft" };
}
