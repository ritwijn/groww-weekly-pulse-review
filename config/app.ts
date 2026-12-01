/**
 * Application configuration that is safe to commit (no secrets).
 * Secrets live in environment variables; see lib/env.ts.
 */

export type AgentId =
  | "theme-analyst"
  | "fee-investigator"
  | "quote-curator"
  | "pulse-writer"
  | "explainer-writer"
  | "qa-critic"
  | "publisher";

export type LlmProvider = "anthropic" | "groq";

/** Mapped per provider: Groq gpt-oss `reasoning_effort`, Claude `effort`. */
export type Effort = "low" | "medium" | "high";

export interface ModelSettings {
  provider: LlmProvider;
  model: string;
  effort: Effort;
  /** Output cap per call. Groq counts it against tokens-per-minute, so keep request + cap under the limit. */
  maxOutputTokens: number;
}

export interface AgentSettings extends ModelSettings {
  maxIterations: number;
}

/**
 * Groq free tier by default. Every Groq model has its own 8,000 tokens-per-minute allowance
 * (checked 2026-11-30), so agents that run at the same time sit on different models:
 * Theme Analyst ∥ Fee Investigator and Pulse Writer ∥ Explainer Writer.
 * To move one agent to Claude once ANTHROPIC_API_KEY is set, change its entry below,
 * e.g. `{ ...claude, effort: "high", maxOutputTokens: 8000, maxIterations: 15 }`.
 */
const gptOss120: AgentSettings = {
  provider: "groq",
  model: "openai/gpt-oss-120b",
  effort: "medium",
  maxOutputTokens: 2500,
  maxIterations: 12,
};
const qwen: AgentSettings = { ...gptOss120, model: "qwen/qwen3.8-27b" };
const gptOss20: AgentSettings = { ...gptOss120, model: "openai/gpt-oss-20b" };

/**
 * Per-provider pacing. `tpm`: tokens per minute per model (requests are sized to fit, and Groq
 * counts the output cap too). `minIntervalMs`: gap between requests.
 */
export const PROVIDER_LIMITS: Record<LlmProvider, { tpm: number; minIntervalMs: number }> = {
  groq: { tpm: 8_000, minIntervalMs: 0 },
  anthropic: { tpm: 400_000, minIntervalMs: 0 },
};

/** Kept as alternatives; switch an agent by pointing it at one of these. */
export const alternatives = { gptOss120, qwen, gptOss20 };

/**
 * Default: Claude Opus 5.5 through the Anthropic API (its own key and workspace spend limit,
 * separate from any claude.ai account). Cheaper alternatives are a one-line change here,
 * e.g. model "claude-sonnet-5-5" or "claude-haiku-5-5".
 */
const claudeAgent: AgentSettings = {
  provider: "anthropic",
  model: "claude-opus-5-5",
  effort: "high",
  // Adaptive thinking counts toward the output cap, so leave room for reasoning plus the answer.
  maxOutputTokens: 16_000,
  maxIterations: 12,
};

export const appConfig = {
  appName: "Groww Weekly Pulse",

  stores: {
    playStore: { enabled: true, appId: "com.nextbillion.groww", country: "in", lang: "en" },
    appStore: { enabled: true, appId: 1404871703, country: "in" },
  },

  schedule: {
    /**
     * No cron is scheduled (removed from vercel.json on 2026-12-01): an admin starts each run.
     * To bring the weekly run back, add `{ "path": "/api/cron/weekly", "schedule": cron }` to vercel.json
     * (Vercel cron runs in UTC: 03:30 UTC = 09:00 IST).
     */
    cron: "30 3 * * 1",
    label: "when an admin clicks Analyze reviews",
    timeZone: "Asia/Kolkata",
  },

  analysis: {
    windowWeeks: 12,
    minWindowWeeks: 8,
    maxThemes: 5,
    topThemes: 3,
    quoteCount: 3,
    maxQuoteWords: 40,
    minFeeMentions: 5,
    /** Small batches keep each classification request well under free-tier tokens-per-minute limits. */
    classifyBatchSize: 50,
    /**
     * Minimum real words for a review to be analyzed (see lib/analysis/review-filter.ts, which also
     * drops repetitive and generic-praise reviews). Excluded reviews still count toward totals.
     */
    minWordsForThemes: 4,
    /**
     * Every analyzable review is classified (~2,900 in a 12-week window, ~$3 per run on
     * Opus 5.5). This is only a safety cap: above it, a stratified sample is classified instead.
     */
    maxReviewsToClassify: 6000,
    otherBucketMaxShare: 0.15,
    /** Review text is shortened to this many characters in agent tool results (full text is kept for quotes). */
    snippetChars: 160,
    /** Agents keep only the most recent tool results in context; older ones are trimmed. */
    keepRecentToolResults: 2,
  },

  outputs: {
    pulseMaxWords: 250,
    explainerMaxBullets: 6,
    explainerSourceCount: 2,
  },

  feeKeywordFamilies: {
    "DP charges": ["dp charge", "dp charges", "depository charge", "depository participant"],
    "Exit load": ["exit load"],
    Brokerage: ["brokerage", "brokerage charge", "brokerage fee"],
    "Account maintenance charges (AMC)": ["amc", "account maintenance", "annual maintenance"],
    "STT / taxes": ["stt", "securities transaction tax", "gst", "stamp duty"],
    "Pledge / MTF charges": ["pledge", "mtf", "margin trading", "interest charged"],
    "Mandate / auto-pay": ["mandate", "autopay", "auto pay", "auto-debit", "auto debit"],
    "Unexpected deductions": ["hidden charge", "extra charge", "deducted", "deduction", "charged extra"],
  } as Record<string, string[]>,

  officialDomains: [
    "groww.in",
    "sebi.gov.in",
    "amfiindia.com",
    "nseindia.com",
    "bseindia.com",
    "cdslindia.com",
    "nsdl.co.in",
  ],

  toneBlocklist: [
    "best",
    "amazing",
    "awesome",
    "we apologize",
    "sorry for",
    "you should invest",
    "guaranteed",
    "risk-free",
    "don't worry",
  ],

  agents: {
    "theme-analyst": claudeAgent,
    "fee-investigator": claudeAgent,
    "quote-curator": { ...claudeAgent, effort: "medium" },
    "pulse-writer": claudeAgent,
    "explainer-writer": claudeAgent,
    "qa-critic": claudeAgent,
    publisher: { ...claudeAgent, effort: "medium" },
  } satisfies Record<AgentId, AgentSettings>,

  /** Separate Groq model = separate rate-limit bucket from the agents. */
  classification: { provider: "anthropic", model: "claude-opus-5-5", effort: "low", maxOutputTokens: 8000 } satisfies ModelSettings,

  limits: {
    runTokenBudget: 1_500_000,
    manualRunsPerDay: 2,
    /** Keep every workflow step under the Vercel Hobby 300 s function limit. */
    stepBudgetSeconds: 240,
    loginAttemptsPerWindow: 5,
    loginWindowMinutes: 15,
  },

  email: {
    placeholderRecipients: ["product-team@example.com", "support-team@example.com"],
  },
} as const;

export type AppConfig = typeof appConfig;
