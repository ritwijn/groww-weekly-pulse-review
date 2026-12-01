import { connection } from "next/server";
import { tapeReviews } from "@/lib/queries/reviews";

/**
 * The review tape: the latest real reviews run past like a market ticker, red for 1–2★,
 * green for 4–5★. It pauses on hover and stays still for reduced-motion users.
 */
export async function ReviewTape() {
  await connection();
  const items = await tapeReviews();
  if (items.length === 0) return null;
  const tone = (r: number) => (r <= 2 ? "text-debit" : r >= 4 ? "text-emerald-deep" : "text-gate-deep");
  const row = items.map((r) => (
    <li key={r.id} className="flex shrink-0 items-baseline gap-2.5 px-6">
      <span className={`font-figure text-sm ${tone(r.rating)}`} aria-label={`${r.rating} out of 5 stars`}>
        {r.rating}★
      </span>
      <span className="font-voice max-w-[28rem] truncate text-[15px] text-ink">&ldquo;{r.text}&rdquo;</span>
    </li>
  ));
  return (
    <section aria-label="Latest reviews" className="tape overflow-hidden border-y border-line bg-white/70">
      <div className="flex items-center">
        <p className="z-10 shrink-0 self-stretch border-r border-line bg-canvas px-4 py-2.5 text-xs font-semibold text-slate-600 sm:px-8">Just in</p>
        <ul className="tape-track flex w-max py-2.5" aria-hidden={false}>
          {row}
          {/* The second copy makes the loop seamless; screen readers skip it. */}
          {items.map((r) => (
            <li key={`dup-${r.id}`} aria-hidden className="flex shrink-0 items-baseline gap-2.5 px-6">
              <span className={`font-figure text-sm ${tone(r.rating)}`}>{r.rating}★</span>
              <span className="font-voice max-w-[28rem] truncate text-[15px] text-ink">&ldquo;{r.text}&rdquo;</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
