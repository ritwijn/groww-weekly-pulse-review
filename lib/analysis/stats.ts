import { createHash } from "node:crypto";
import { OTHER_THEME, type ThemeDraft, type ThemeStats } from "@/lib/schemas";

const DAY_MS = 86_400_000;
const RECENT_DAYS = 28;

export interface SampleItem {
  id: string;
  reviewedAt: Date;
  rating: number;
}

const hashKey = (seed: string, id: string) => createHash("sha1").update(`${seed}:${id}`).digest("hex");

/**
 * Deterministic stratified sample by (ISO week, rating), proportional to stratum size.
 * Same inputs + seed always give the same sample, so a run can be re-checked.
 */
export function stratifiedSample<T extends SampleItem>(items: T[], max: number, seed: string): T[] {
  if (items.length <= max) return items;
  const strata = new Map<string, T[]>();
  for (const item of items) {
    const week = Math.floor(item.reviewedAt.getTime() / (7 * DAY_MS));
    const key = `${week}:${item.rating}`;
    (strata.get(key) ?? strata.set(key, []).get(key)!).push(item);
  }
  const ratio = max / items.length;
  const picked: T[] = [];
  const leftovers: T[] = [];
  for (const group of strata.values()) {
    const sorted = [...group].sort((a, b) => hashKey(seed, a.id).localeCompare(hashKey(seed, b.id)));
    const quota = Math.floor(group.length * ratio);
    picked.push(...sorted.slice(0, quota));
    leftovers.push(...sorted.slice(quota));
  }
  // Fill the rounding remainder deterministically.
  leftovers.sort((a, b) => hashKey(seed, a.id).localeCompare(hashKey(seed, b.id)));
  return [...picked, ...leftovers.slice(0, max - picked.length)];
}

export interface Assigned {
  themeId: string;
  rating: number;
  reviewedAt: Date;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * All theme numbers come from here, never from an LLM [RI-6].
 * score = share × (1 + negative share) × recency weight; top N named themes by score [RI-2].
 */
export function computeThemeStats(
  draft: ThemeDraft,
  assigned: Assigned[],
  now: Date,
  topN: number,
): { themes: ThemeStats[]; topThemes: string[] } {
  const total = assigned.length || 1;
  const recentCutoff = now.getTime() - RECENT_DAYS * DAY_MS;
  const defs = [
    ...draft.themes,
    { id: OTHER_THEME, label: "Other", description: "Reviews that fit none of the themes", inclusion_rule: "", kind: "other" as const },
  ];

  const stats = defs.map((def) => {
    const rows = assigned.filter((a) => a.themeId === def.id);
    const count = rows.length;
    const neg = rows.filter((r) => r.rating <= 2).length;
    const recent = rows.filter((r) => r.reviewedAt.getTime() >= recentCutoff).length;
    const share = count / total;
    const negShare = count ? neg / count : 0;
    const recentShare = count ? recent / count : 0;
    const avgRating = count ? round1(rows.reduce((s, r) => s + r.rating, 0) / count) : 0;
    // Code backstop: an overwhelmingly positive theme counts as praise whatever it was labeled.
    const kind = def.kind !== "other" && count > 0 && avgRating >= 4.3 && negShare < 0.15 ? "praise" : def.kind;
    return {
      id: def.id,
      label: def.label,
      description: def.description,
      kind,
      count,
      sharePct: round1(share * 100),
      avgRating,
      negSharePct: round1(negShare * 100),
      recentSharePct: round1(recentShare * 100),
      score: Math.round(share * (1 + negShare) * (0.5 + recentShare) * 10_000) / 10_000,
      rank: 0,
    } satisfies ThemeStats;
  });

  // The pulse is about what's going wrong: problems and requests rank ahead of praise,
  // which only fills a top slot when there aren't enough actionable themes [PRD WP-2].
  const actionable = (s: ThemeStats) => s.kind === "problem" || s.kind === "request";
  const ranked = stats
    .filter((s) => s.id !== OTHER_THEME && s.count > 0)
    .sort((a, b) => Number(actionable(b)) - Number(actionable(a)) || b.score - a.score);
  ranked.forEach((s, i) => (s.rank = i + 1));
  return { themes: stats, topThemes: ranked.slice(0, topN).map((s) => s.id) };
}

/** True when the theme set needs another pass: too much falls into Other. */
export function needsRefinement(themes: ThemeStats[], otherMaxShare: number): boolean {
  const other = themes.find((t) => t.id === OTHER_THEME);
  return (other?.sharePct ?? 0) > otherMaxShare * 100;
}
