/**
 * Pure rate-limit logic (no DB): parsing provider headers and deciding how long to wait.
 * Groq sends x-ratelimit-{limit,remaining,reset}-{requests,tokens}; tokens are per minute,
 * requests per day. A 429 carries retry-after (seconds).
 */

export interface RateState {
  remainingTokens: number | null;
  tokensResetAt: Date | null;
  remainingRequests: number | null;
  requestsResetAt: Date | null;
  blockedUntil: Date | null;
}

export const emptyRateState = (): RateState => ({
  remainingTokens: null,
  tokensResetAt: null,
  remainingRequests: null,
  requestsResetAt: null,
  blockedUntil: null,
});

/** Parses durations like "7.66s", "2m59.56s", "1h2m3s", "250ms". Returns milliseconds or null. */
export function parseDuration(value: string | undefined | null): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (/^\d+(\.\d+)?$/.test(trimmed)) return Math.round(Number(trimmed) * 1000);
  const re = /(\d+(?:\.\d+)?)(ms|h|m|s)/g;
  let total = 0;
  let matched = false;
  for (const m of trimmed.matchAll(re)) {
    matched = true;
    const n = Number(m[1]);
    total += m[2] === "h" ? n * 3_600_000 : m[2] === "m" ? n * 60_000 : m[2] === "s" ? n * 1000 : n;
  }
  return matched ? Math.round(total) : null;
}

function num(value: string | undefined): number | null {
  if (value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Normalizes header names to lower case before reading. */
export function stateFromHeaders(headers: Record<string, string> | undefined, now: Date): Partial<RateState> {
  if (!headers) return {};
  const h = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  const at = (ms: number | null) => (ms === null ? null : new Date(now.getTime() + ms));
  const update: Partial<RateState> = {};
  if ("x-ratelimit-remaining-tokens" in h) {
    update.remainingTokens = num(h["x-ratelimit-remaining-tokens"]);
    update.tokensResetAt = at(parseDuration(h["x-ratelimit-reset-tokens"]));
  }
  if ("x-ratelimit-remaining-requests" in h) {
    update.remainingRequests = num(h["x-ratelimit-remaining-requests"]);
    update.requestsResetAt = at(parseDuration(h["x-ratelimit-reset-requests"]));
  }
  // Anthropic: anthropic-ratelimit-{requests,tokens,input-tokens}-{remaining,reset}, resets as RFC 3339 times.
  const isoReset = (v: string | undefined) => {
    const t = v ? Date.parse(v) : NaN;
    return Number.isFinite(t) ? new Date(t) : null;
  };
  if ("anthropic-ratelimit-input-tokens-remaining" in h || "anthropic-ratelimit-tokens-remaining" in h) {
    const remaining = num(h["anthropic-ratelimit-input-tokens-remaining"] ?? h["anthropic-ratelimit-tokens-remaining"]);
    update.remainingTokens = remaining;
    update.tokensResetAt = isoReset(h["anthropic-ratelimit-input-tokens-reset"] ?? h["anthropic-ratelimit-tokens-reset"]);
  }
  if ("anthropic-ratelimit-requests-remaining" in h) {
    update.remainingRequests = num(h["anthropic-ratelimit-requests-remaining"]);
    update.requestsResetAt = isoReset(h["anthropic-ratelimit-requests-reset"]);
  }
  const retryAfter = parseDuration(h["retry-after"]);
  if (retryAfter !== null) update.blockedUntil = at(retryAfter);
  return update;
}

/**
 * How long to wait before a call that needs about `estimatedTokens`, given the last-seen state.
 * Returns 0 when it's fine to go now.
 */
export function waitMsFor(state: RateState, estimatedTokens: number, now: Date): number {
  const until = (d: Date | null) => (d ? Math.max(0, d.getTime() - now.getTime()) : 0);
  let wait = until(state.blockedUntil);
  if (state.remainingRequests !== null && state.remainingRequests <= 0) {
    wait = Math.max(wait, until(state.requestsResetAt));
  }
  if (state.remainingTokens !== null && state.remainingTokens < estimatedTokens) {
    wait = Math.max(wait, until(state.tokensResetAt));
  }
  return wait;
}

/** Rough token estimate for pacing (≈4 characters per token). Pacing only; never used for billing. */
export const estimateTokens = (text: string) => Math.ceil(text.length / 4);
