import { APICallError } from "ai";
import { MockLanguageModelV4 } from "ai/test";

/** One scripted model response. */
export type Turn =
  | {
      reasoning?: string;
      text?: string;
      toolCalls?: { name: string; input: unknown }[];
      headers?: Record<string, string>;
      usage?: { input: number; output: number };
    }
  | { error: "rate_limit"; retryAfterSeconds: number }
  | { error: "server" }
  | { error: "tool_rejected"; tool: string };

let callCounter = 0;

/**
 * A scripted stand-in for a real model (Groq or Claude). Each call consumes the next turn;
 * after the script runs out it keeps returning a plain "done" message.
 */
export function fakeModel(turns: Turn[]) {
  const calls: unknown[] = [];
  let index = 0;
  const model = new MockLanguageModelV4({
    doGenerate: async (options) => {
      calls.push(options);
      const turn = turns[index++] ?? { text: "done" };
      if ("error" in turn) {
        if (turn.error === "rate_limit") {
          throw new APICallError({
            message: "Rate limit reached",
            url: "https://api.groq.com/openai/v1/chat/completions",
            requestBodyValues: {},
            statusCode: 429,
            responseHeaders: { "retry-after": String(turn.retryAfterSeconds) },
            isRetryable: false,
          });
        }
        if (turn.error === "tool_rejected") {
          throw new APICallError({
            message: `tool call validation failed: parameters for tool ${turn.tool} did not match schema: errors: [/limit: maximum: got 20, want 15]`,
            url: "https://api.groq.com/openai/v1/chat/completions",
            requestBodyValues: {},
            statusCode: 400,
            isRetryable: false,
          });
        }
        throw new APICallError({
          message: "Internal error",
          url: "https://api.groq.com/openai/v1/chat/completions",
          requestBodyValues: {},
          statusCode: 500,
          isRetryable: false,
        });
      }
      const content = [
        ...(turn.reasoning ? [{ type: "reasoning" as const, text: turn.reasoning }] : []),
        ...(turn.text ? [{ type: "text" as const, text: turn.text }] : []),
        ...(turn.toolCalls ?? []).map((c) => ({
          type: "tool-call" as const,
          toolCallId: `call_${++callCounter}`,
          toolName: c.name,
          input: JSON.stringify(c.input),
        })),
      ];
      return {
        content,
        finishReason: { unified: turn.toolCalls?.length ? "tool-calls" : "stop", raw: undefined },
        usage: {
          inputTokens: { total: turn.usage?.input ?? 100, noCache: turn.usage?.input ?? 100, cacheRead: 0, cacheWrite: 0 },
          outputTokens: { total: turn.usage?.output ?? 20, text: turn.usage?.output ?? 20, reasoning: 0 },
        },
        response: { headers: turn.headers },
        warnings: [],
      };
    },
  });
  return Object.assign(model, { calls, consumed: () => index });
}
