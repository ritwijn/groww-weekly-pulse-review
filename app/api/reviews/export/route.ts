import { z } from "zod";
import { toCsv } from "@/lib/csv";
import { jsonError } from "@/lib/http";
import { EXPORT_SETS, exportReviews, type ExportRow } from "@/lib/queries/reviews";

const Query = z.object({
  set: z.enum(EXPORT_SETS).default("window"),
  runId: z.string().uuid().optional(),
});

const BASE_COLUMNS: (keyof ExportRow & string)[] = [
  "source_review_id",
  "source",
  "dataset",
  "reviewed_at",
  "rating",
  "text",
  "app_version",
];

/**
 * Public, read-only CSV downloads of stored reviews [RC-7].
 * Only GET is exported, so uploads (POST/PUT) get 405 from Next.js.
 */
export async function GET(request: Request) {
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const query = Query.safeParse(params);
  if (!query.success) return jsonError(400, "Invalid query: set must be one of " + EXPORT_SETS.join(", "));
  const { set, runId } = query.data;
  if (set === "run" && !runId) return jsonError(400, "runId is required for set=run");

  const rows = await exportReviews(set, runId);
  if (set === "run" && rows.length === 0) return jsonError(404, "No reviews recorded for that run");

  const columns = set === "run" ? [...BASE_COLUMNS, "theme_id" as const] : BASE_COLUMNS;
  const date = new Date().toISOString().slice(0, 10);
  const name = set === "run" ? `groww-reviews-run-${runId!.slice(0, 8)}` : `groww-reviews-${set}`;

  return new Response(toCsv(rows, columns), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}-${date}.csv"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
