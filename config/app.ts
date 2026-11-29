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

export type Effort = "low" | "medium" | "high" | "xhigh" | "max";

export interface AgentSettings {
  model: string;
  effort: Effort;
  maxIterations: number;
}

const defaultAgent: AgentSettings = {
  model: "claude-opus-5-5",
  effort: "high",
  maxIterations: 15,
};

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
    classifyBatchSize: 100,
    otherBucketMaxShare: 0.15,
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
    "theme-analyst": defaultAgent,
    "fee-investigator": defaultAgent,
    "quote-curator": { ...defaultAgent, effort: "medium" },
    "pulse-writer": defaultAgent,
    "explainer-writer": defaultAgent,
    "qa-critic": defaultAgent,
    publisher: { ...defaultAgent, effort: "medium" },
  } satisfies Record<AgentId, AgentSettings>,

  classification: { model: "claude-opus-5-5", effort: "medium" as Effort },

  limits: {
    runTokenBudget: 1_500_000,
    manualRunsPerDay: 5,
    runCostAlertUsd: 2,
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
