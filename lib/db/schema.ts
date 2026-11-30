import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const reviewSource = pgEnum("review_source", ["play_store", "app_store"]);

/** `seed`: initial dataset loaded by the developer; `scraped`: added by scheduled collection. */
export const reviewDataset = pgEnum("review_dataset", ["seed", "scraped"]);

/** `local`: started by the developer script (npm run pipeline:local); never counts toward the Run now cap. */
export const runTrigger = pgEnum("run_trigger", ["cron", "manual", "local"]);

export const runState = pgEnum("run_state", [
  "QUEUED",
  "COLLECTING",
  "ANALYZING",
  "WRITING",
  "REVIEWING",
  "PUBLISHING",
  "AWAITING_APPROVAL",
  "NEEDS_ATTENTION",
  "COMPLETED",
  "FAILED",
]);

export const proposalAction = pgEnum("proposal_action", ["doc", "email"]);

export const proposalStatus = pgEnum("proposal_status", [
  "pending",
  "approved",
  "rejected",
  "superseded",
  "executed",
  "failed",
]);

export const approvalDecision = pgEnum("approval_decision", ["approved", "rejected"]);

/** Public reviews (PII-scrubbed text only). */
export const reviews = pgTable(
  "reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    source: reviewSource("source").notNull(),
    sourceReviewId: text("source_review_id").notNull(),
    dataset: reviewDataset("dataset").notNull().default("scraped"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }).notNull(),
    rating: smallint("rating").notNull(),
    textScrubbed: text("text_scrubbed").notNull(),
    appVersion: text("app_version"),
    fetchedAt: createdAt(),
  },
  (t) => [
    uniqueIndex("reviews_source_review_unique").on(t.source, t.sourceReviewId),
    index("reviews_reviewed_at_idx").on(t.reviewedAt),
  ],
);

export const runs = pgTable(
  "runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    trigger: runTrigger("trigger").notNull(),
    state: runState("state").notNull().default("QUEUED"),
    /**
     * Set to 1 while a run is between QUEUED and PUBLISHING, NULL otherwise.
     * The unique index on it allows only one such run at a time [RC-2].
     */
    activeSlot: smallint("active_slot"),
    windowStart: date("window_start"),
    windowEnd: date("window_end"),
    reviewCount: integer("review_count"),
    costUsd: numeric("cost_usd", { precision: 10, scale: 4 }).notNull().default("0"),
    error: text("error"),
    workflowRunId: text("workflow_run_id"),
    startedAt: createdAt(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("runs_single_active").on(t.activeSlot),
    index("runs_started_at_idx").on(t.startedAt),
  ],
);

/** Theme assignment snapshot per run. */
export const runReviews = pgTable(
  "run_reviews",
  {
    runId: uuid("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    reviewId: uuid("review_id")
      .notNull()
      .references(() => reviews.id, { onDelete: "cascade" }),
    themeId: text("theme_id"),
    /** Short per-run handle shown to agents as "R<ordinal>" (saves tokens vs. UUIDs). */
    ordinal: integer("ordinal").notNull(),
    /** True if this review is in the classified sample (all window reviews stay searchable). */
    inSample: boolean("in_sample").notNull().default(false),
  },
  (t) => [
    uniqueIndex("run_reviews_pk").on(t.runId, t.reviewId),
    uniqueIndex("run_reviews_ordinal").on(t.runId, t.ordinal),
  ],
);

/** Versioned JSON outputs of each step (collection report, themes, insights, pulse, ...). */
export const artifacts = pgTable(
  "artifacts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    version: integer("version").notNull().default(1),
    json: jsonb("json").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("artifacts_run_kind_version").on(t.runId, t.kind, t.version)],
);

/** The single event log behind the live view, replay, cost display and audit trail. */
export const agentEvents = pgTable(
  "agent_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    seq: integer("seq").notNull(),
    agentId: text("agent_id").notNull(),
    type: text("type").notNull(),
    payload: jsonb("payload").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("agent_events_run_seq").on(t.runId, t.seq)],
);

export const llmUsage = pgTable(
  "llm_usage",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    agentId: text("agent_id").notNull(),
    model: text("model").notNull(),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    cacheReadTokens: integer("cache_read_tokens").notNull().default(0),
    costUsd: numeric("cost_usd", { precision: 10, scale: 4 }).notNull().default("0"),
    createdAt: createdAt(),
  },
  (t) => [index("llm_usage_run_idx").on(t.runId)],
);

export const proposals = pgTable(
  "proposals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    action: proposalAction("action").notNull(),
    version: integer("version").notNull().default(1),
    payload: jsonb("payload").notNull(),
    payloadSha256: text("payload_sha256").notNull(),
    validation: jsonb("validation").notNull(),
    status: proposalStatus("status").notNull().default("pending"),
    allowDuplicate: boolean("allow_duplicate").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("proposals_run_action_version").on(t.runId, t.action, t.version)],
);

export const approvals = pgTable("approvals", {
  id: uuid("id").primaryKey().defaultRandom(),
  proposalId: uuid("proposal_id")
    .notNull()
    .references(() => proposals.id, { onDelete: "cascade" }),
  decision: approvalDecision("decision").notNull(),
  payloadSha256: text("payload_sha256").notNull(),
  actor: text("actor").notNull().default("admin"),
  decidedAt: createdAt(),
});

export const mcpCalls = pgTable(
  "mcp_calls",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id").references(() => runs.id, { onDelete: "cascade" }),
    proposalId: uuid("proposal_id").references(() => proposals.id, { onDelete: "set null" }),
    method: text("method").notNull(),
    tool: text("tool"),
    request: jsonb("request").notNull(),
    response: jsonb("response"),
    ok: boolean("ok").notNull(),
    durationMs: integer("duration_ms").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("mcp_calls_run_idx").on(t.runId)],
);

/** The simulated doc that the `append_to_doc` MCP tool appends to. Append-only. */
export const docEntries = pgTable(
  "doc_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    weekOf: date("week_of").notNull(),
    runId: uuid("run_id").references(() => runs.id, { onDelete: "set null" }),
    entry: jsonb("entry").notNull(),
    allowDuplicate: boolean("allow_duplicate").notNull().default(false),
    /** Link to the Google Doc the entry was also appended to, when Google is connected. */
    externalUrl: text("external_url"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("doc_entries_week_unique")
      .on(t.weekOf)
      .where(sql`${t.allowDuplicate} = false`),
  ],
);

/** Drafts created by the `create_email_draft` MCP tool. There is no "sent" status by design. */
export const emailDrafts = pgTable("email_drafts", {
  id: uuid("id").primaryKey().defaultRandom(),
  runId: uuid("run_id").references(() => runs.id, { onDelete: "set null" }),
  to: jsonb("to").$type<string[]>().notNull(),
  subject: text("subject").notNull(),
  bodyMarkdown: text("body_markdown").notNull(),
  status: text("status", { enum: ["draft"] }).notNull().default("draft"),
  /** Link to the Gmail draft, when Google is connected. */
  externalUrl: text("external_url"),
  createdAt: createdAt(),
});

/** Curated official sources for fee explanations. */
export const sources = pgTable(
  "sources",
  {
    id: text("id").primaryKey(),
    feeTopic: text("fee_topic").notNull(),
    url: text("url").notNull(),
    title: text("title").notNull(),
    publisher: text("publisher").notNull(),
    facts: jsonb("facts").$type<string[]>().notNull(),
    verifiedAt: date("verified_at").notNull(),
  },
  (t) => [index("sources_fee_topic_idx").on(t.feeTopic)],
);

/** Fixed-window counters for login rate limiting, keyed by a hash of the client IP. */
export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull().default(0),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Last-seen rate-limit state per LLM model, from provider response headers (and 429s).
 * Shared across serverless instances so parallel agents pace themselves together.
 */
export const llmRateState = pgTable("llm_rate_state", {
  model: text("model").primaryKey(),
  remainingTokens: integer("remaining_tokens"),
  tokensResetAt: timestamp("tokens_reset_at", { withTimezone: true }),
  remainingRequests: integer("remaining_requests"),
  requestsResetAt: timestamp("requests_reset_at", { withTimezone: true }),
  /** Set from a 429 `retry-after`: no calls to this model before this time. */
  blockedUntil: timestamp("blocked_until", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
