/**
 * Confirmation sentences shown above each Approve button [AP-8]. Built from the same proposal
 * payload that is hashed and sent to MCP, so the words can't disagree with the action.
 */
import type { AppendToDocArgs, CreateEmailDraftArgs } from "@/lib/mcp/contracts";

export function docConfirmation(payload: Pick<AppendToDocArgs, "date">, opts: { duplicate?: boolean } = {}): string {
  return opts.duplicate
    ? `Approve appending a second Week of ${payload.date} entry to the Pulse Log.`
    : `Approve appending the Week of ${payload.date} entry to the Pulse Log.`;
}

export function emailConfirmation(payload: Pick<CreateEmailDraftArgs, "to" | "subject">): string {
  const to = payload.to.length ? payload.to.join(", ") : "no recipients";
  return `Approve creating an email draft to ${to} with the subject "${payload.subject}". It will not be sent.`;
}
