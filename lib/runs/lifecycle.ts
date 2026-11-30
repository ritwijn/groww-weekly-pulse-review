import { and, count, eq, gte, ne, sql } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { runs } from "@/lib/db/schema";
import type { EmitFn } from "@/lib/events";

export type RunState = (typeof runs.state.enumValues)[number];

/** States in which a run holds the single "active" slot (before it waits for approval) [RC-2]. */
const ACTIVE_STATES: RunState[] = ["QUEUED", "COLLECTING", "ANALYZING", "WRITING", "REVIEWING", "PUBLISHING"];
const TERMINAL_STATES: RunState[] = ["COMPLETED", "FAILED"];

export class RunAlreadyActiveError extends Error {
  constructor() {
    super("Another run is already in progress. Wait for it to reach approval or finish.");
    this.name = "RunAlreadyActiveError";
  }
}

const isUniqueViolation = (error: unknown) => {
  const e = error as { code?: string; cause?: { code?: string } };
  return e.code === "23505" || e.cause?.code === "23505";
};

export async function createRun(db: Db, trigger: "cron" | "manual" | "local"): Promise<string> {
  try {
    const [row] = await db.insert(runs).values({ trigger, state: "QUEUED", activeSlot: 1 }).returning({ id: runs.id });
    return row.id;
  } catch (error) {
    if (isUniqueViolation(error)) throw new RunAlreadyActiveError();
    throw error;
  }
}

export async function setRunState(
  db: Db,
  emit: EmitFn,
  runId: string,
  state: RunState,
  extra: { error?: string; reviewCount?: number; windowStart?: string; windowEnd?: string; workflowRunId?: string } = {},
): Promise<void> {
  await db
    .update(runs)
    .set({
      state,
      activeSlot: ACTIVE_STATES.includes(state) ? 1 : null,
      finishedAt: TERMINAL_STATES.includes(state) ? new Date() : undefined,
      ...extra,
    })
    .where(eq(runs.id, runId));
  await emit("orchestrator", "run.state", { state, ...(extra.error ? { error: extra.error } : {}) });
}

export async function getRun(db: Db, runId: string) {
  const [row] = await db.select().from(runs).where(eq(runs.id, runId));
  return row ?? null;
}

/** Manual runs in the last 24 hours that didn't fail (for the daily cap); failed runs can be retried. */
export async function manualRunsToday(db: Db, now: Date = new Date()): Promise<number> {
  const since = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const [row] = await db
    .select({ n: count() })
    .from(runs)
    .where(and(eq(runs.trigger, "manual"), gte(runs.startedAt, since), ne(runs.state, "FAILED")));
  return row?.n ?? 0;
}

export async function addRunCost(db: Db, runId: string, usd: number): Promise<void> {
  await db.update(runs).set({ costUsd: sql`${runs.costUsd} + ${usd.toFixed(6)}` }).where(eq(runs.id, runId));
}
