import { createHash } from "node:crypto";
import { z } from "zod";

/** The only two MCP tools that exist. There is deliberately no send tool [MCP-1, MCP-6]. */
export const MCP_TOOL_NAMES = ["append_to_doc", "create_email_draft"] as const;
export type McpToolName = (typeof MCP_TOOL_NAMES)[number];

/** PRD §9.2 */
export const AppendToDocArgs = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  top_themes: z.array(z.string().min(1)).min(1).max(5),
  weekly_pulse: z.string().min(1).max(4000),
  identified_fee_issue: z.string().min(1).max(200),
  explanation_bullets: z.array(z.string().min(1)).min(1).max(6),
  source_links: z.array(z.string().url().startsWith("https://")).length(2),
  run_id: z.string().uuid().optional(),
  allow_duplicate: z.boolean().optional(),
});
export type AppendToDocArgs = z.infer<typeof AppendToDocArgs>;

/** PRD §9.3 */
export const CreateEmailDraftArgs = z.object({
  to: z.array(z.string().email()).max(10),
  subject: z.string().min(1).max(200),
  body_markdown: z.string().min(1).max(10_000),
  run_id: z.string().uuid().optional(),
});
export type CreateEmailDraftArgs = z.infer<typeof CreateEmailDraftArgs>;

/** Serializes with sorted keys so the same payload always hashes the same. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

/** The fingerprint an approval is bound to [ADR-4]. */
export const payloadSha256 = (payload: unknown) => createHash("sha256").update(canonicalJson(payload)).digest("hex");
