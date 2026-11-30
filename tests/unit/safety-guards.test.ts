import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MCP_TOOL_NAMES } from "@/lib/mcp/contracts";

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name === "node_modules" || name.startsWith(".")) return [];
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

const files = ["app", "lib", "workflows", "components", "prompts", "config"].flatMap((d) => sourceFiles(d));

describe("no email can ever be sent [MCP-6]", () => {
  it("has no send-style tool, route or API anywhere in the app code", () => {
    const forbidden = /\b(send_email|sendEmail|sendMail|send_mail|gmail\.send|messages\/send|drafts\/send|nodemailer|resend\.emails|sgMail)\b/;
    const offenders = files.filter((f) => forbidden.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });

  it("exposes exactly the two MCP tools", () => {
    expect([...MCP_TOOL_NAMES].sort()).toEqual(["append_to_doc", "create_email_draft"]);
    const route = readFileSync("app/api/mcp/route.ts", "utf8");
    const registered = [...route.matchAll(/registerTool\(\s*"([^"]+)"/g)].map((m) => m[1]).sort();
    expect(registered).toEqual(["append_to_doc", "create_email_draft"]);
  });

  it("the Gmail integration only calls drafts.create", () => {
    const google = readFileSync("lib/google/client.ts", "utf8");
    const endpoints = [...google.matchAll(/https:\/\/gmail\.googleapis\.com[^`"]*/g)].map((m) => m[0]);
    expect(endpoints).toEqual(["https://gmail.googleapis.com/gmail/v1/users/me/drafts"]);
  });

  it("drafts have no 'sent' status in the schema", () => {
    const schema = readFileSync("lib/db/schema.ts", "utf8");
    expect(schema).toMatch(/status: text\("status", \{ enum: \["draft"\] \}\)/);
  });
});

describe("agents hold no side-effect tools [Principle 2]", () => {
  it("only declares read, propose or submit tools", () => {
    // Every defineTool({ ... kind: "..." }) call, across the app.
    const kinds = files.flatMap((f) =>
      [...readFileSync(f, "utf8").matchAll(/defineTool\(\{\s*name:\s*"[^"]+",\s*kind:\s*"([a-z]+)"/g)].map((m) => m[1]),
    );
    expect(kinds.length).toBeGreaterThan(10);
    expect(new Set(kinds.filter((k) => !["read", "propose"].includes(k)))).toEqual(new Set());
  });

  it("never calls the MCP client from agent tools or agent code", () => {
    const agentCode = files.filter((f) => f.startsWith("lib/tools/") || f.startsWith("lib/agents/") || f.startsWith("prompts/"));
    expect(agentCode.filter((f) => /callMcpTool|lib\/mcp\/client/.test(readFileSync(f, "utf8")))).toEqual([]);
  });

  it("calls MCP only from the approved-proposal executor", () => {
    const callers = files.filter((f) => /callMcpTool\(/.test(readFileSync(f, "utf8"))).sort();
    expect(callers).toEqual(["lib/mcp/client.ts", "lib/pipeline/execute.ts"]);
  });
});
