import { and, eq, sql } from "drizzle-orm";
import { appConfig, type AgentId, type ModelSettings } from "@/config/app";
import type { AgentCheckpoint, AgentContext, CheckpointStore, TokenBudget } from "@/lib/agents/types";
import { loadArtifact, saveArtifact } from "@/lib/analysis/run-data";
import type { Db } from "@/lib/db/client";
import { artifacts, llmUsage, runs } from "@/lib/db/schema";
import { dbEmitter, type EmitFn } from "@/lib/events";
import { resolveModel, type ProviderKeys } from "@/lib/llm/models";
import { dbRateStore } from "@/lib/llm/rate-store";

/** Writes one usage row and adds its cost to the run total. */
export function dbUsageRecorder(db: Db, runId: string): AgentContext["recordUsage"] {
  return async (u) => {
    await db.insert(llmUsage).values({
      runId,
      agentId: u.agentId,
      model: u.model,
      inputTokens: u.inputTokens,
      outputTokens: u.outputTokens,
      cacheReadTokens: u.cacheReadTokens,
      costUsd: u.costUsd.toFixed(6),
    });
    if (u.costUsd > 0) {
      await db
        .update(runs)
        .set({ costUsd: sql`${runs.costUsd} + ${u.costUsd.toFixed(6)}` })
        .where(eq(runs.id, runId));
    }
  };
}

export interface RunServices {
  db: Db;
  runId: string;
  keys: ProviderKeys;
  emit: EmitFn;
  budget: TokenBudget;
  /** Epoch ms by which the current invocation must hand back control (workflow steps only). */
  deadline?: number;
}

/** Checkpoints live as artifacts ("checkpoint:<agent>"); clearing deletes them. */
export function dbCheckpointStore(db: Db, runId: string, agentId: string): CheckpointStore {
  const kind = `checkpoint:${agentId}`;
  return {
    load: () => loadArtifact<AgentCheckpoint>(db, runId, kind),
    save: async (c) => {
      await saveArtifact(db, runId, kind, c);
    },
    clear: async () => {
      await db.delete(artifacts).where(and(eq(artifacts.runId, runId), eq(artifacts.kind, kind)));
    },
  };
}

export function runServices(db: Db, runId: string, keys: ProviderKeys, budgetUsed = 0): RunServices {
  return {
    db,
    runId,
    keys,
    emit: dbEmitter(db, runId),
    budget: { limit: appConfig.limits.runTokenBudget, used: budgetUsed },
  };
}

/** Builds the production context for one agent from config/app.ts. */
export function agentContext(services: RunServices, agentId: AgentId): AgentContext {
  const settings = appConfig.agents[agentId];
  return { ...contextFor(services, settings), checkpoint: dbCheckpointStore(services.db, services.runId, agentId) };
}

export function contextFor(services: RunServices, settings: ModelSettings & { maxIterations?: number }): AgentContext {
  return {
    runId: services.runId,
    settings: { ...settings, maxIterations: settings.maxIterations ?? 15 },
    model: resolveModel(settings, services.keys),
    emit: services.emit,
    recordUsage: dbUsageRecorder(services.db, services.runId),
    rateStore: dbRateStore(services.db),
    budget: services.budget,
    deadline: services.deadline,
  };
}
