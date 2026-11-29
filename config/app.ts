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

export type LlmProvider = "groq" | "anthropic";

/** Mapped per provider: Groq gpt-oss `reasoning_effort`, Claude `effort`. */
export type Effort = "low" | "medium" | "high";

export interface ModelSettings {
  provider: LlmProvider;
  model: string;
  effort: Effort;
}

export interface AgentSettings extends ModelSettings {
  maxIterations: number;
}

/**
 * Groq free tier by default. To move one agent to Claude once ANTHROPIC_API_KEY
 * is set, change its entry below, e.g. `{ ...claude, effort: "high", maxIterations: 15 }`.
 */
const groqAgent: AgentSettings = {
  provider: "groq",
  model: "openai/gpt-oss-120b",
  effort: "high",
  maxIterations: 15,
};

/** Optional per-agent override; requires ANTHROPIC_API_KEY. */
export const claude = { provider: "anthropic", model: "claude-opus-5-5" } as const satisfies Pick<
  ModelSettings,
  "provider" | "model"
>;

export const appConfig = {
  appName: "Groww Weekly Pulse",

  stores: {
    playStore: { enabled: true, appId: "com.nextbillion.groww", country: "in", lang: "en" },
    appStore: { enabled: true, appId: 1404871703, country: "in" },
  },

  schedule: {
    /** Must match vercel.json. Vercel cron runs in UTC: 03:30 UTC = 09:00 IST. */
    cron: "30 3 * * 1",
    label: "Mondays, 09:00 IST",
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
    classifyBatchSize: 40,
    /** Free-tier budget: classify at most this many reviews per run (stratified sample beyond it). */
    maxReviewsToClassify: 1500,
    otherBucketMaxShare: 0.15,
    /** Review text is shortened to this many characters in agent tool results (full text is kept for quotes). */
    snippetChars: 220,
    /** Agents keep only the most recent tool results in context; older ones are trimmed. */
    keepRecentToolResults: 4,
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
    "theme-analyst": groqAgent,
    "fee-investigator": groqAgent,
    "quote-curator": { ...groqAgent, effort: "medium" },
    "pulse-writer": groqAgent,
    "explainer-writer": groqAgent,
    "qa-critic": groqAgent,
    publisher: { ...groqAgent, effort: "medium" },
  } satisfies Record<AgentId, AgentSettings>,

  /** Separate Groq model = separate rate-limit bucket from the agents. */
  classification: { provider: "groq", model: "openai/gpt-oss-20b", effort: "low" } satisfies ModelSettings,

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
