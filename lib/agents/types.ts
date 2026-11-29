import type { LanguageModel, ModelMessage } from "ai";
import type { z } from "zod";
import type { AgentId, ModelSettings } from "@/config/app";
import type { EmitFn } from "@/lib/events";
import type { RateStore } from "@/lib/llm/rate-store";
import type { AnyAgentTool } from "@/lib/tools/define-tool";

export interface AgentDefinition<O extends z.ZodType = z.ZodType> {
  id: AgentId;
  name: string;
  /** Versioned system prompt (front-matter `version`), loaded from prompts/<id>.md. */
  system: { text: string; version: string };
  tools: AnyAgentTool[];
  /** Final output schema; becomes the agent's `submit_<name>` tool. */
  output: O;
  outputName: string;
  outputDescription: string;
  /**
   * Extra checks run when the agent submits (after the schema). Return a message to reject the
   * submission; the agent sees it as a failed tool call and can try again.
   */
  validateOutput?: (output: z.infer<O>) => Promise<string | null>;
}

export interface UsageRecord {
  agentId: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  costUsd: number;
}

export interface TokenBudget {
  limit: number;
  used: number;
}

/** Saved progress of an agent that had to pause for a rate-limit wait. */
export interface AgentCheckpoint {
  messages: ModelMessage[];
  steps: number;
  submitErrors: number;
  nudges: number;
  totals: { inputTokens: number; outputTokens: number };
}

export interface CheckpointStore {
  load(): Promise<AgentCheckpoint | null>;
  save(checkpoint: AgentCheckpoint): Promise<void>;
  clear(): Promise<void>;
}

/** Everything an agent run needs from its surroundings; DB-backed in production, in-memory in tests. */
export interface AgentContext {
  runId: string;
  settings: ModelSettings & { maxIterations: number };
  model: LanguageModel;
  emit: EmitFn;
  recordUsage: (usage: UsageRecord) => Promise<void>;
  rateStore: RateStore;
  budget: TokenBudget;
  /** Waits longer than this end the step with a ResumeLaterError instead of sleeping in place. */
  maxInlineWaitMs?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => Date;
  /** Lets a paused agent continue where it left off instead of starting over. */
  checkpoint?: CheckpointStore;
  /** Epoch ms by which this invocation must hand back control (serverless step budget). */
  deadline?: number;
}

export interface AgentResult<T> {
  output: T;
  usage: { inputTokens: number; outputTokens: number };
  steps: number;
  durationMs: number;
}

/** The provider asked us to wait longer than a step should; the workflow should sleep and retry. */
export class ResumeLaterError extends Error {
  constructor(
    public readonly waitMs: number,
    public readonly model: string,
  ) {
    super(`Rate limit for ${model}: resume in ${Math.ceil(waitMs / 1000)} s`);
    this.name = "ResumeLaterError";
  }
}

export class AgentFailedError extends Error {
  constructor(
    public readonly agentId: string,
    reason: string,
  ) {
    super(`${agentId} failed: ${reason}`);
    this.name = "AgentFailedError";
  }
}
