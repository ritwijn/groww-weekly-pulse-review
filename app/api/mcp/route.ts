import { timingSafeEqual } from "node:crypto";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { db } from "@/lib/db";
import { serverEnv } from "@/lib/env";
import { jsonError } from "@/lib/http";
import { AppendToDocArgs, CreateEmailDraftArgs } from "@/lib/mcp/contracts";
import { appendToDoc, createEmailDraft, DuplicateWeekError } from "@/lib/mcp/server-tools";

/**
 * The app's own MCP server [MCP-1]. It exposes exactly two tools, append_to_doc and
 * create_email_draft, which write to the in-app Pulse Log and Email Drafts. It is called
 * only by the app's MCP client after an admin approves, and requires the internal token.
 */

function authorized(request: Request): boolean {
  const header = request.headers.get("authorization") ?? "";
  const expected = Buffer.from(`Bearer ${serverEnv().MCP_INTERNAL_TOKEN}`);
  const actual = Buffer.from(header);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

const text = (value: unknown) => [{ type: "text" as const, text: JSON.stringify(value) }];

function buildServer() {
  const server = new McpServer({ name: "groww-pulse-actions", version: "1.0.0" });

  server.registerTool(
    "append_to_doc",
    {
      title: "Append to Pulse Log",
      description: "Appends one weekly entry to the Pulse Log (and the connected Google Doc, if any). Append-only.",
      inputSchema: AppendToDocArgs,
      annotations: { destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async (args) => {
      try {
        const result = await appendToDoc(db(), args);
        return { content: text(result), structuredContent: result };
      } catch (error) {
        if (error instanceof DuplicateWeekError) return { content: text({ error: error.message }), isError: true };
        throw error;
      }
    },
  );

  server.registerTool(
    "create_email_draft",
    {
      title: "Create email draft",
      description: "Saves an email draft for the product and support teams (and in the connected Gmail, if any). Drafts are never sent.",
      inputSchema: CreateEmailDraftArgs,
      annotations: { destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async (args) => {
      const result = await createEmailDraft(db(), args);
      return { content: text(result), structuredContent: result };
    },
  );

  return server;
}

const handler = createMcpHandler(() => buildServer());

async function handle(request: Request): Promise<Response> {
  if (!authorized(request)) return jsonError(401, "Unauthorized");
  return handler.fetch(request);
}

export const POST = handle;
export const GET = handle;
export const DELETE = handle;
