CREATE TABLE "llm_rate_state" (
	"model" text PRIMARY KEY NOT NULL,
	"remaining_tokens" integer,
	"tokens_reset_at" timestamp with time zone,
	"remaining_requests" integer,
	"requests_reset_at" timestamp with time zone,
	"blocked_until" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
