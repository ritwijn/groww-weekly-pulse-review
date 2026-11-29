import { createHash } from "node:crypto";
import { and, asc, eq, gt, sql } from "drizzle-orm";
import { scrubPii } from "@/lib/collect/pii";
import type { Db } from "@/lib/db/client";
import { agentEvents } from "@/lib/db/schema";

/** Every event type the live workflow view understands (architecture §7). */
export const EVENT_TYPES = [
  "run.state",
  "agent.started",
  "agent.resumed",
  "agent.thinking",
  "tool.called",
  "tool.result",
  "agent.output",
  "agent.handoff",
  "agent.finished",
  "agent.failed",
  "qa.revision_requested",
  "approval.requested",
  "approval.decided",
  "mcp.call",
  "warning",
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export type EmitFn = (agentId: string, type: EventType, payload: Record<string, unknown>) => Promise<void>;

const MAX_PAYLOAD_BYTES = 8 * 1024;

/**
 * Keeps payloads small and safe for a public page: re-scrubs PII in every string,
 * and replaces oversized payloads with a truncated preview plus a hash of the original.
 */
export function preparePayload(payload: Record<string, unknown>): Record<string, unknown> {
  const scrubbed = JSON.parse(
    JSON.stringify(payload, (_key, value) => (typeof value === "string" ? scrubPii(value) : value)),
  ) as Record<string, unknown>;
  const json = JSON.stringify(scrubbed);
  if (Buffer.byteLength(json) <= MAX_PAYLOAD_BYTES) return scrubbed;
  return {
    truncated: true,
    sha256: createHash("sha256").update(json).digest("hex"),
    bytes: Buffer.byteLength(json),
    preview: json.slice(0, MAX_PAYLOAD_BYTES - 200),
  };
}

/**
 * Appends an event with the next sequence number for the run. Parallel agents can race
 * for the same number; the unique (run_id, seq) index rejects the loser, which retries.
 */
export function dbEmitter(db: Db, runId: string): EmitFn {
  return async (agentId, type, payload) => {
    const body = preparePayload(payload);
    for (let attempt = 0; attempt < 8; attempt++) {
      try {
        await db.execute(sql`
          INSERT INTO ${agentEvents} (run_id, seq, agent_id, type, payload)
          SELECT ${runId}, COALESCE(MAX(seq), 0) + 1, ${agentId}, ${type}, ${JSON.stringify(body)}::jsonb
          FROM ${agentEvents} WHERE run_id = ${runId}`);
        return;
      } catch (error) {
        const code = (error as { code?: string; cause?: { code?: string } }).code ??
          (error as { cause?: { code?: string } }).cause?.code;
        if (code !== "23505") throw error;
      }
    }
    throw new Error(`Could not assign an event sequence number for run ${runId}`);
  };
}

export async function readEvents(db: Db, runId: string, afterSeq = 0) {
  return db
    .select({
      seq: agentEvents.seq,
      agentId: agentEvents.agentId,
      type: agentEvents.type,
      payload: agentEvents.payload,
      createdAt: agentEvents.createdAt,
    })
    .from(agentEvents)
    .where(and(eq(agentEvents.runId, runId), gt(agentEvents.seq, afterSeq)))
    .orderBy(asc(agentEvents.seq))
    .limit(500);
}

/** Collects events in memory (tests and local scripts). */
export function memoryEmitter(): EmitFn & { events: { agentId: string; type: EventType; payload: Record<string, unknown> }[] } {
  const events: { agentId: string; type: EventType; payload: Record<string, unknown> }[] = [];
  const emit = (async (agentId: string, type: EventType, payload: Record<string, unknown>) => {
    events.push({ agentId, type, payload: preparePayload(payload) });
  }) as EmitFn & { events: typeof events };
  emit.events = events;
  return emit;
}
