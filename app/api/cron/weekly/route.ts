import { timingSafeEqual } from "node:crypto";
import { collectReviews } from "@/lib/collect/collect";
import { db } from "@/lib/db";
import { serverEnv } from "@/lib/env";
import { jsonError } from "@/lib/http";

/** Collection of both stores fits comfortably; this caps the function under the Hobby limit. */
export const maxDuration = 240;

function hasValidCronSecret(request: Request): boolean {
  const header = request.headers.get("authorization") ?? "";
  const expected = Buffer.from(`Bearer ${serverEnv().CRON_SECRET}`);
  const actual = Buffer.from(header);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/**
 * Weekly trigger, called by Vercel Cron (Mondays 09:00 IST; see vercel.json).
 * P2: collects new reviews from both stores. P5 replaces this with "start the weekly workflow".
 */
export async function GET(request: Request) {
  if (!hasValidCronSecret(request)) return jsonError(401, "Unauthorized");
  const report = await collectReviews(db());
  console.log(JSON.stringify({ event: "weekly_collection", ...report }));
  return Response.json({ ok: true, report });
}
