import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import type { Db } from "@/lib/db/client";
import { mcpCalls } from "@/lib/db/schema";
import { MCP_TOOL_NAMES, type McpToolName } from "./contracts";

const CALL_TIMEOUT_MS = 30_000;

export class UnexpectedToolsError extends Error {
  constructor(found: string[]) {
    super(`MCP server exposes unexpected tools (${found.join(", ")}); refusing to call it.`);
    this.name = "UnexpectedToolsError";
  }
}

export interface McpCallResult {
  ok: boolean;
  result: unknown;
  error?: string;
}

/**
 * Calls one tool on the app's MCP server after approval [MCP-2]. Fails closed if the server's
 * tool list isn't exactly the two expected tools. Every request and response is logged [MCP-7].
 */
export async function callMcpTool(opts: {
  db: Db;
  baseUrl: string;
  token: string;
  runId: string;
  proposalId: string;
  tool: McpToolName;
  args: Record<string, unknown>;
  fetchImpl?: typeof fetch;
}): Promise<McpCallResult> {
  const client = new Client({ name: "groww-pulse-executor", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL("/api/mcp", opts.baseUrl), {
    requestInit: { headers: { Authorization: `Bearer ${opts.token}` } },
    ...(opts.fetchImpl ? { fetch: opts.fetchImpl } : {}),
  });

  const log = async (method: string, tool: string | null, request: unknown, response: unknown, ok: boolean, started: number) => {
    await opts.db.insert(mcpCalls).values({
      runId: opts.runId,
      proposalId: opts.proposalId,
      method,
      tool,
      request: request as object,
      response: (response ?? null) as object | null,
      ok,
      durationMs: Date.now() - started,
    });
  };

  const timeout = <T>(p: Promise<T>) =>
    Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(new Error("MCP call timed out")), CALL_TIMEOUT_MS))]);

  try {
    await timeout(client.connect(transport));

    let started = Date.now();
    const listed = await timeout(client.listTools());
    const names = listed.tools.map((t) => t.name).sort();
    const expected = [...MCP_TOOL_NAMES].sort();
    const listOk = names.length === expected.length && names.every((n, i) => n === expected[i]);
    await log("tools/list", null, {}, { tools: names }, listOk, started);
    if (!listOk) throw new UnexpectedToolsError(names);

    started = Date.now();
    const request = { name: opts.tool, arguments: opts.args };
    const response = await timeout(client.callTool(request));
    const ok = !response.isError;
    await log("tools/call", opts.tool, request, response, ok, started);

    const firstText = Array.isArray(response.content)
      ? (response.content as { type: string; text?: string }[]).find((c) => c.type === "text")?.text
      : undefined;
    const parsed = response.structuredContent ?? (firstText ? safeJson(firstText) : null);
    return ok
      ? { ok, result: parsed }
      : { ok, result: parsed, error: (parsed as { error?: string } | null)?.error ?? "MCP tool returned an error" };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!(error instanceof UnexpectedToolsError)) {
      await log("error", opts.tool, { name: opts.tool }, { error: message }, false, Date.now());
    }
    return { ok: false, result: null, error: message };
  } finally {
    await client.close().catch(() => {});
  }
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return { text };
  }
}
