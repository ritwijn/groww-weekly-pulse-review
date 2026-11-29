import "server-only";
import { sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
}

/**
 * Fixed-window counter in Postgres. A single upsert makes increment-and-check
 * atomic, so concurrent requests can't both slip under the limit.
 */
export async function consumeRateLimit(
  key: string,
  limit: number,
  windowMinutes: number,
): Promise<RateLimitResult> {
  const t = schema.rateLimits;
  const window = sql`make_interval(mins => ${windowMinutes})`;
  const rows = await db()
    .insert(t)
    .values({ key, count: 1 })
    .onConflictDoUpdate({
      target: t.key,
      set: {
        count: sql`CASE WHEN ${t.windowStart} < now() - ${window} THEN 1 ELSE ${t.count} + 1 END`,
        windowStart: sql`CASE WHEN ${t.windowStart} < now() - ${window} THEN now() ELSE ${t.windowStart} END`,
      },
    })
    .returning({ count: t.count });

  const count = rows[0]?.count ?? limit + 1;
  return { allowed: count <= limit, remaining: Math.max(0, limit - count) };
}

export async function resetRateLimit(key: string): Promise<void> {
  await db().delete(schema.rateLimits).where(sql`${schema.rateLimits.key} = ${key}`);
}
