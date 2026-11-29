import { describe, expect, it } from "vitest";
import { z } from "zod";
import { runAgent } from "@/lib/agents/run-agent";
import { type AgentContext, type AgentDefinition, AgentFailedError, ResumeLaterError, type UsageRecord } from "@/lib/agents/types";
import { memoryEmitter } from "@/lib/events";
import { memoryRateStore } from "@/lib/llm/rate-store";
import { defineTool } from "@/lib/tools/define-tool";
import { fakeModel, type Turn } from "../fakes/fake-model";

const Answer = z.object({ theme: z.string().min(3), count: z.number().int() });

const lookups: string[] = [];
const lookup = defineTool({
  name: "lookup",
  kind: "read",
  description: "Look something up",
  input: z.object({ query: z.string() }),
  execute: async ({ query }) => {
    lookups.push(query);
    return { hits: 3 };
  },
});

const agent: AgentDefinition<typeof Answer> = {
  id: "theme-analyst",
  name: "Theme Analyst",
  system: { text: "You analyze reviews.", version: "test-1" },
  tools: [lookup],
  output: Answer,
  outputName: "answer",
  outputDescription: "Submit the answer.",
};

function setup(turns: Turn[], overrides: Partial<AgentContext> = {}) {
  const model = fakeModel(turns);
  const emit = memoryEmitter();
  const usage: UsageRecord[] = [];
  const rateStore = memoryRateStore();
  const sleeps: number[] = [];
  const ctx: AgentContext = {
    runId: "run-1",
    settings: { provider: "groq", model: "openai/gpt-oss-120b", effort: "high", maxOutputTokens: 1000, maxIterations: 6 },
    model,
    emit,
    recordUsage: async (u) => {
      usage.push(u);
    },
    rateStore,
    budget: { limit: 100_000, used: 0 },
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    now: () => new Date("2026-11-30T10:00:00Z"),
    ...overrides,
  };
  return { ctx, model, emit, usage, rateStore, sleeps };
}

describe("runAgent", () => {
  it("runs tools, then returns the submitted output with events and usage", async () => {
    const { ctx, emit, usage, rateStore } = setup([
      {
        reasoning: "I should look up DP charges first.",
        toolCalls: [{ name: "lookup", input: { query: "dp charges" } }],
        headers: { "x-ratelimit-remaining-tokens": "7000", "x-ratelimit-reset-tokens": "6s" },
      },
      { toolCalls: [{ name: "submit_answer", input: { theme: "Pricing confusion", count: 42 } }] },
    ]);

    const result = await runAgent(agent, { reviews: [] }, ctx);

    expect(result.output).toEqual({ theme: "Pricing confusion", count: 42 });
    expect(result.steps).toBe(2);
    expect(lookups).toContain("dp charges");
    expect(emit.events.map((e) => e.type)).toEqual([
      "agent.started",
      "agent.thinking",
      "tool.called",
      "tool.result",
      "agent.output",
      "agent.finished",
    ]);
    expect(emit.events[0].payload).toMatchObject({ model: "groq/openai/gpt-oss-120b", promptVersion: "test-1" });
    expect(usage).toHaveLength(2);
    expect(usage[0]).toMatchObject({ agentId: "theme-analyst", inputTokens: 100, outputTokens: 20, costUsd: 0 });
    expect(ctx.budget.used).toBe(240);
    const state = await rateStore.get("groq/openai/gpt-oss-120b");
    expect(state.remainingTokens).toBe(7000);
  });

  it("lets the agent fix an invalid submission", async () => {
    const { ctx, emit } = setup([
      { toolCalls: [{ name: "submit_answer", input: { theme: "x", count: "many" } }] },
      { toolCalls: [{ name: "submit_answer", input: { theme: "Login issues", count: 7 } }] },
    ]);
    const result = await runAgent(agent, {}, ctx);
    expect(result.output.theme).toBe("Login issues");
    expect(emit.events.some((e) => e.type === "tool.result" && "error" in e.payload)).toBe(true);
  });

  it("fails after three invalid submissions", async () => {
    const bad: Turn = { toolCalls: [{ name: "submit_answer", input: { theme: "x", count: 1 } }] };
    const { ctx, emit } = setup([bad, bad, bad]);
    await expect(runAgent(agent, {}, ctx)).rejects.toBeInstanceOf(AgentFailedError);
    expect(emit.events.at(-1)?.type).toBe("agent.failed");
  });

  it("nudges an agent that stops without submitting", async () => {
    const { ctx, model } = setup([
      { text: "Here is my answer: pricing." },
      { toolCalls: [{ name: "submit_answer", input: { theme: "Pricing", count: 3 } }] },
    ]);
    const result = await runAgent(agent, {}, ctx);
    expect(result.output.theme).toBe("Pricing");
    expect(model.consumed()).toBe(2);
  });

  it("turns a 429 into ResumeLaterError and remembers the block", async () => {
    const { ctx, rateStore } = setup([{ error: "rate_limit", retryAfterSeconds: 90 }]);
    const error = await runAgent(agent, {}, ctx).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ResumeLaterError);
    expect((error as ResumeLaterError).waitMs).toBe(90_000);
    const state = await rateStore.get("groq/openai/gpt-oss-120b");
    expect(state.blockedUntil?.toISOString()).toBe("2026-11-30T10:01:30.000Z");
  });

  it("waits briefly in place, but defers long waits to the workflow", async () => {
    const short = setup([{ toolCalls: [{ name: "submit_answer", input: { theme: "Fees", count: 1 } }] }]);
    await short.rateStore.update("groq/openai/gpt-oss-120b", { blockedUntil: new Date("2026-11-30T10:00:05Z") });
    await runAgent(agent, {}, short.ctx);
    expect(short.sleeps).toEqual([5000]);

    const long = setup([{ toolCalls: [{ name: "submit_answer", input: { theme: "Fees", count: 1 } }] }]);
    await long.rateStore.update("groq/openai/gpt-oss-120b", { blockedUntil: new Date("2026-11-30T10:05:00Z") });
    await expect(runAgent(agent, {}, long.ctx)).rejects.toBeInstanceOf(ResumeLaterError);
    expect(long.model.consumed()).toBe(0);
  });

  it("saves progress on a long wait and resumes where it left off", async () => {
    const saved: unknown[] = [];
    let stored: unknown = null;
    const checkpoint = {
      load: async () => stored as never,
      save: async (c: unknown) => {
        saved.push(c);
        stored = c;
      },
      clear: async () => {
        stored = null;
      },
    };
    // First invocation: one tool step, then the rate store says "wait 2 minutes".
    const first = setup([{ toolCalls: [{ name: "lookup", input: { query: "step one" } }], headers: { "retry-after": "120" } }], { checkpoint });
    await expect(runAgent(agent, { task: "x" }, first.ctx)).rejects.toBeInstanceOf(ResumeLaterError);
    expect(saved).toHaveLength(1);
    expect((stored as { steps: number }).steps).toBe(1);

    // Second invocation: picks up the saved conversation and submits.
    const second = setup([{ toolCalls: [{ name: "submit_answer", input: { theme: "Resumed theme", count: 2 } }] }], { checkpoint });
    const result = await runAgent(agent, { task: "x" }, second.ctx);
    expect(result.output.theme).toBe("Resumed theme");
    expect(result.steps).toBe(2);
    expect(second.emit.events[0].type).toBe("agent.resumed");
    const prompt = JSON.stringify(second.model.calls[0]);
    expect(prompt).toContain("step one");
    expect(stored).toBeNull();
  });

  it("lets the agent correct a tool call the provider rejected", async () => {
    const { ctx, emit } = setup([
      { error: "tool_rejected", tool: "lookup" },
      { toolCalls: [{ name: "submit_answer", input: { theme: "Recovered", count: 1 } }] },
    ]);
    const result = await runAgent(agent, {}, ctx);
    expect(result.output.theme).toBe("Recovered");
    expect(emit.events.some((e) => e.type === "tool.result" && String(e.payload.error).includes("rejected"))).toBe(true);
  });

  it("keeps counting steps across a resume and warns before the limit", async () => {
    let stored: unknown = { messages: [{ role: "user", content: "{}" }], steps: 2, submitErrors: 0, nudges: 0, totals: { inputTokens: 0, outputTokens: 0 } };
    const checkpoint = { load: async () => stored as never, save: async (c: unknown) => void (stored = c), clear: async () => void (stored = null) };
    const loop: Turn = { toolCalls: [{ name: "lookup", input: { query: "again" } }] };
    const { ctx, model } = setup(Array(10).fill(loop), {
      checkpoint,
      settings: { provider: "groq", model: "openai/gpt-oss-120b", effort: "high", maxOutputTokens: 1000, maxIterations: 4 },
    });
    await expect(runAgent(agent, {}, ctx)).rejects.toThrow(/no answer within 4 steps/);
    expect(model.consumed()).toBe(2);
    expect(JSON.stringify(model.calls.at(-1))).toContain("left. Stop researching");
  });

  it("stops at the iteration cap", async () => {
    const loop: Turn = { toolCalls: [{ name: "lookup", input: { query: "again" } }] };
    const { ctx } = setup(Array(10).fill(loop), {
      settings: { provider: "groq", model: "openai/gpt-oss-120b", effort: "high", maxOutputTokens: 1000, maxIterations: 3 },
    });
    await expect(runAgent(agent, {}, ctx)).rejects.toThrow(/no answer within 3 steps/);
  });

  it("stops when the run token budget is used up", async () => {
    const loop: Turn = { toolCalls: [{ name: "lookup", input: { query: "again" } }], usage: { input: 900, output: 100 } };
    const { ctx } = setup(Array(10).fill(loop), { budget: { limit: 1500, used: 0 } });
    await expect(runAgent(agent, {}, ctx)).rejects.toThrow(/token budget/);
  });

  it("reports provider errors as agent failures", async () => {
    const { ctx } = setup([{ error: "server" }]);
    await expect(runAgent(agent, {}, ctx)).rejects.toThrow(/theme-analyst failed: Internal error/);
  });
});
