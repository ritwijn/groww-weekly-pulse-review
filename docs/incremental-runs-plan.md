# Plan: analyze only the new week, against the 12 weeks already analyzed

| | |
|---|---|
| Status | Planned, not started |
| Written | 2026-12-01 |
| Replaces | Re-filtering and re-classifying the whole 12-week window on every run |

## Problem

Every run re-filters and re-classifies all reviews in the 12-week window, although 11 of those 12 weeks were already analyzed by the previous run. On the 1 Dec 2026 run that meant 2,908 reviews classified in about 60 batches, and a theme refinement pass that reclassified all of them again, for a total of $5.56. Most of that work repeats last week's.

## Why not analyze the new week on its own

- **Volume.** About 240 specific reviews arrive per week (2,908 ÷ 12). That is thin for themes: one loud bug can look like the top issue when it is normal noise.
- **Trends.** The most useful line in a weekly pulse is what changed ("app lag jumped this week"). That needs the earlier weeks as a baseline.
- **The brief** asks for reviews from the last 8–12 weeks, so the 12-week view stays in the output.

## Proposal

1. **Collect and filter only reviews since the last run.** Each review is filtered once; the result is stored with the review.
2. **Classify only the new reviews.** A review keeps its theme across runs instead of per run.
3. **Keep a stable theme set.** Themes persist from week to week. The Theme Analyst only proposes changes when "Other" passes its limit (15%) or a new cluster appears, and then only the affected reviews are relabelled.
4. **Compute the 12-week view from stored labels.** Add the new week, drop the oldest, all in code with no model calls.
5. **Write the pulse about change.** This week compared with the previous 11 weeks (what's new, what's rising, what's fading), still with the top 3 themes, 3 real quotes and 3 actions, under 250 words.

## Data changes

| Change | Why |
|---|---|
| `reviews.value` (`analyze` / `short` / `generic`) and `filtered_at` | Filter each review once |
| `themes` table: id, label, description, kind, version, created_at, retired_at | Themes persist across runs |
| `review_themes`: review_id, theme_id, theme_version, classified_at | A review keeps its theme across runs |
| `runs.new_since` (timestamp) | Which reviews a run is responsible for |
| `run_reviews` kept as a per-run snapshot | The trace, playback and CSV keep working |

## Edge cases

- **First run, or no stored themes:** run as today (define themes, classify the whole window), then store the results.
- **A quiet week (under ~50 specific reviews):** still classify them, but the pulse leans on the 12-week view and says the week was quiet.
- **Themes change:** relabel only reviews in changed or split themes; bump the theme version so older runs stay readable.
- **A missed week:** `new_since` is the last completed run, so a two-week gap is picked up in one run.
- **Quotes:** quotes come from the new week first, falling back to the 12-week window when the week has no good candidate.

## Expected effect

| | Today (1 Dec run) | Incremental (estimate) |
|---|---|---|
| Reviews classified | 2,908 (twice, with refinement) | ~240 |
| Classification batches | ~120 | ~5 |
| Cost per run | $5.56 | ~$1–1.50 |

The estimate needs a real run to confirm.

## Steps

1. Migration: the tables and columns above; backfill from the 1 Dec run (its themes become theme version 1, its labels the first `review_themes`).
2. Collector: fetch since `new_since`, filter and store `value`.
3. Classifier: classify only unlabelled analyzable reviews against the stored themes.
4. Theme Analyst: review, don't redefine — propose changes only when the trigger fires.
5. Stats in code: 12-week counts plus this-week deltas per theme.
6. Pulse Writer prompt: lead with what changed this week.
7. UI: show "new this week" next to the 12-week numbers in the review sieve and the brief.
8. Tests: incremental classification, theme versioning, quiet week, missed week.
