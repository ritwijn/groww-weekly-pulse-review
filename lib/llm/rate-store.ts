import { eq, sql } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { llmRateState } from "@/lib/db/schema";
import { emptyRateState, type RateState } from "./rate-limit";

/** Postgres-backed rate state, shared by all serverless instances. */
export interface RateStore {
  get(model: string): Promise<RateState>;
  update(model: string, update: Partial<RateState>): Promise<void>;
}

export function dbRateStore(db: Db): RateStore {
  return {
    async get(model) {
      const [row] = await db.select().from(llmRateState).where(eq(llmRateState.model, model));
      if (!row) return emptyRateState();
      return {
        remainingTokens: row.remainingTokens,
        tokensResetAt: row.tokensResetAt,
        remainingRequests: row.remainingRequests,
        requestsResetAt: row.requestsResetAt,
        blockedUntil: row.blockedUntil,
      };
    },
    async update(model, update) {
      if (Object.keys(update).length === 0) return;
      await db
        .insert(llmRateState)
        .values({ model, ...update })
        .onConflictDoUpdate({ target: llmRateState.model, set: { ...update, updatedAt: sql`now()` } });
    },
  };
}

/** In-memory store for tests and local scripts. */
export function memoryRateStore(): RateStore & { states: Map<string, RateState> } {
  const states = new Map<string, RateState>();
  return {
    states,
    async get(model) {
      return states.get(model) ?? emptyRateState();
    },
    async update(model, update) {
      states.set(model, { ...(states.get(model) ?? emptyRateState()), ...update });
    },
  };
}
