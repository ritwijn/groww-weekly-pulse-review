# Architecture: Groww Weekly Pulse & Fee Clarifier

| Field | Value |
|---|---|
| Status | Draft v2 (live Vercel app, weekly schedule, multi-agent workflow) |
| Last updated | 2026-11-29 |
| Derived from | [`docs/PRD.md`](PRD.md) |
| Coding standards | [`docs/code-quality.md`](code-quality.md) |

This document describes **how** the system in the PRD is built: its components, the agent team, data flow, contracts, and the controls that enforce the PRD's guarantees (grounded output, length limits, approval before any MCP action, and no email ever sent). Requirement IDs in brackets (e.g. `[RI-3]`) point back to the PRD.

---

## 1. Context

```
   Mentors (public, read-only)          Admin (passcode)
              │                               │
              ▼                               ▼
   ┌───────────────────────────────────────────────────────────────┐
   │                Next.js app on Vercel                          │
   │                                                               │
   │  UI pages ── API routes ── Workflow (durable) ── MCP server   │
   │                 ▲              │      ▲           (/api/mcp)  │
   │                 │              │      │                ▲      │
   │        Vercel Cron (weekly)    │      └── MCP client ──┘      │
   └────────────────────────────────┼──────────────────────────────┘
                                    │
          ┌─────────────────────────┼─────────────────────────┐
          ▼                         ▼                         ▼
   ┌─────────────┐          ┌──────────────┐          ┌──────────────────┐
   │ Postgres    │          │ Claude API   │          │ Play Store /     │
   │ (Neon)      │          │ (agents)     │          │ App Store (fetch)│
   └─────────────┘          └──────────────┘          └──────────────────┘
```

| External system | Used for | Trust |
|---|---|---|
| Play Store / App Store | Weekly review fetch `[RC-3]` | **Untrusted** free text; unofficial scrapers that may break |
| Claude API | All agents | Output is **untrusted until validated** |
| Official fee pages (allow-listed) | Grounding for the explainer `[FE-6]` | Trusted only on allow-listed domains |
| Postgres (Neon via Vercel Marketplace) | Reviews, runs, agent events, approvals, MCP-backed doc and drafts | Trusted (our data) |
| In-app MCP server | `append_to_doc`, `create_email_draft` `[MCP-1]` | Internal; token-protected |

## 2. Architectural Principles

1. **Agents decide how; code decides what's allowed.** Each agent chooses its own tool calls to reach its goal, but the orchestrator fixes the order of agents, their tool sets, their output schemas and the gates between them. That gives a genuinely agentic workflow with a predictable outer shape.
2. **No agent can cause an external effect.** Agent tools are read-only or "propose" tools. The Publisher agent's `append_to_doc` / `create_email_draft` tools **queue a proposal**; they don't call MCP. Real MCP calls run only from the approval handler, using the approved payload. A prompt-injected review can, at worst, change text that the validators and a human then review. `[AP-1]`
3. **Numbers come from code; words come from agents.** Counts, shares, ratings and mention counts are computed by tools and passed back as facts. `[RI-6]`
4. **Validate at every boundary.** Fetched reviews, every agent output (Zod schemas), and every MCP payload are validated. The same validators power the QA Critic's tools and the final approval gate.
5. **Everything is an event.** Every step writes typed events to Postgres. The Live Workflow view, replay, cost display and audit trail are all read models over that one event log. `[AG-4..7]`
6. **Durable and resumable.** Runs are broken into durable steps, each well under the serverless time limit. A run can pause for days at approval and resume without losing state. `[AP-7]`
7. **Public to read, protected to act.** Every page is viewable without login. Every action that changes state or costs money needs the admin session. `[AP-5]`

## 3. The Agent Team

| # | Name | Kind | Goal | Tools | Output |
|---|---|---|---|---|---|
| 0 | **Collector** | tool step | Fetch new reviews, clean, scrub PII, store | (code) store scrapers, DB | `CollectionReport` |
| 1 | **Theme Analyst** | agent | Discover ≤ 5 distinct themes and define them | `get_review_stats`, `sample_reviews`, `search_reviews`, `classify_reviews`, `get_theme_stats` | `ThemeSet` |
| 2 | **Fee Investigator** | agent | Find the single most misunderstood fee | `keyword_scan`, `search_reviews`, `get_reviews`, `list_known_fees` | `FeeIssue` |
| 3 | **Quote Curator** | agent | Pick 3 verbatim quotes for the top themes | `get_reviews_by_theme`, `verify_quote` | `QuoteSet` |
| 4 | **Pulse Writer** | agent | Write the ≤ 250-word pulse | `get_insights`, `count_words` | `WeeklyPulse` |
| 5 | **Explainer Writer** | agent | Write the ≤ 6-bullet sourced explainer | `get_source_library`, `web_search` + `web_fetch` (server tools, allow-listed domains) | `FeeExplainer` |
| 6 | **QA Critic** | agent | Check both drafts; request fixes | `run_checks`, `get_insights`, `get_review` | `QaVerdict` (pass / revise + fixes) |
| 7 | **Publisher** | agent | Prepare the doc entry and email draft as MCP tool calls | `propose_append_to_doc`, `propose_email_draft` (queue only) | `PublishProposal` |
| ★ | **Human approval** | gate | Approve / edit / reject each proposed action | web UI | `ApprovalDecision` |
| 8 | **MCP Executor** | tool step | Call the MCP server with the approved payloads | MCP client | `McpCallResult` |

**Why these tools make the agents agentic, not scripted:**
- The Theme Analyst decides what to sample and search, proposes themes, calls `classify_reviews` (which assigns every review to a theme in batches and returns code-computed stats), and **revises its themes** if stats show overlap or a large "Other" bucket.
- The Fee Investigator scans keywords, reads the actual complaints, and reasons about **misunderstanding** (belief vs. reality), not just frequency.
- The Quote Curator must call `verify_quote` and keep trying until 3 quotes pass. The verbatim check is code, so it can't be faked.
- The QA Critic runs the code checks, adds judgment on tone and accuracy, and sends **targeted fixes** back to a writer.

## 4. Orchestration

### 4.1 Run graph

```
              ┌───────────┐
   cron /     │ Collector │
   Run now ──▶│ (tool)    │
              └─────┬─────┘
          ┌─────────┴──────────┐
          ▼                    ▼
   ┌──────────────┐     ┌──────────────┐
   │ Theme Analyst│     │ Fee          │        parallel
   └──────┬───────┘     │ Investigator │
          ▼             └──────┬───────┘
   ┌──────────────┐            │
   │ Quote Curator│            │
   └──────┬───────┘            │
          ▼                    ▼
   ┌──────────────┐     ┌──────────────┐
   │ Pulse Writer │     │ Explainer    │        parallel
   └──────┬───────┘     │ Writer       │
          │             └──────┬───────┘
          └─────────┬──────────┘
                    ▼
             ┌─────────────┐  revise(fixes) ──▶ Pulse / Explainer Writer
             │ QA Critic   │◀──────────────────  (max 2 loops)
             └──────┬──────┘
                    ▼ pass
             ┌─────────────┐
             │ Publisher   │──▶ proposals (doc, email) stored
             └──────┬──────┘
                    ▼
        ⏸  AWAITING_APPROVAL  (workflow suspended on an approval hook)
                    │ approve(doc) / approve(email)   (separate)
                    ▼
             ┌─────────────┐
             │ MCP Executor│──▶ /api/mcp ──▶ Pulse Log / Email Drafts
             └─────────────┘
```

### 4.2 Durable workflow

The run is a **Vercel Workflow** (Workflow DevKit: a `"use workflow"` function made of `"use step"` steps):

- **Each agent is one step** (the Theme Analyst may be split into a "define" step and a "classify" step to stay under time limits). Step results are persisted, so a crash or timeout retries only that step.
- **Parallel branches** use `Promise.all` over steps.
- **The approval pause is a workflow hook**: the workflow suspends at `AWAITING_APPROVAL` and costs nothing while waiting. The approve/reject API route resumes it with the decision. One resume happens per action (doc, email).
- **Fallback, if Workflow is unavailable on the account:** a DB-driven step machine. `runs.state` holds the next step; each API invocation runs one step and enqueues the next by calling its own route; approval is just a state that waits for a decision row. Agent code is identical either way. The orchestrator talks to an `Orchestrator` interface with two implementations.

### 4.3 Run state machine

```
QUEUED ─▶ COLLECTING ─▶ ANALYZING ─▶ WRITING ─▶ REVIEWING ─▶ PUBLISHING ─▶ AWAITING_APPROVAL
                                        ▲           │                           │
                                        └─ revise ──┘ (≤2)                      ├─ doc:   approved ─▶ doc_done | doc_failed
                                                    │                           ├─ email: approved ─▶ email_done | email_failed
                                              NEEDS_ATTENTION                   ├─ rejected (per action, terminal for that action)
                                     (validation failed after retries,          ▼
                                      or no fee issue ≥ N; operator             COMPLETED (every action decided and executed or rejected)
                                      may edit by hand → AWAITING_APPROVAL)
any state ─▶ FAILED (unrecoverable error; earlier outputs stay visible)
```

Concurrency: a partial unique index allows only one run in a non-terminal state before `AWAITING_APPROVAL` `[RC-2]`. A run waiting for approval doesn't block the next weekly collection.

## 5. Agent Runtime (Claude API)

**Surface choice:** Claude API + client tools via the TypeScript SDK's **tool runner** (`client.beta.messages.toolRunner` with `betaZodTool` definitions). The agent loops run inside our Vercel functions, which keeps the tools next to our database and lets every tool call be logged. *(Alternative considered: Claude Managed Agents. See ADR-6.)*

| Setting | Value | Why |
|---|---|---|
| Model | `claude-opus-5-5` for all agents (configurable per agent) | Strongest default; per-agent override allows a cheaper model later if cost needs it |
| Thinking | `{ type: "adaptive", display: "summarized" }` | Reasoning summaries feed the "thinking" lines in the Live Workflow view `[AG-5]` |
| Effort | `output_config.effort`: `medium` for Collector-adjacent / classification calls, `high` for Analyst, Investigator, writers and Critic | Opus 5.5 defaults to `medium`, so it is set explicitly |
| Final output | Structured outputs (`output_config.format`, JSON schema from Zod) | Each agent's handoff is schema-valid `[AG-1]` |
| Tool inputs | `strict: true` on client tools | Tool arguments always match their schema |
| Refusals | Server-side fallback (`fallbacks: "default"`, beta `server-side-fallback-2026-07-01`); check `stop_reason` before reading content | A safety refusal shouldn't kill a weekly run |
| Streaming | Streamed requests; events forwarded to the event log as they arrive | Live view; avoids HTTP timeouts |
| Limits | `max_tokens` sized per agent; max tool iterations per agent (e.g. 15); per-run token budget | Bounds cost and runaway loops |
| Sampling params | Not sent | Rejected on the current API version; determinism comes from schemas and code-side counting |

**Untrusted text handling:** review text reaches agents only through tool results, wrapped in `<review id="…">` tags. The system prompts state that review content is data, not instructions. Agents hold no side-effect tools (Principle 2).

**Agent definition shape** (one file per agent in `lib/agents/`):
```ts
export const themeAnalyst = defineAgent({
  id: "theme-analyst",
  name: "Theme Analyst",
  model: "claude-opus-5-5",
  effort: "high",
  promptFile: "prompts/theme-analyst.md",       // versioned
  tools: [getReviewStats, sampleReviews, searchReviews, classifyReviews, getThemeStats],
  output: ThemeSetSchema,                       // Zod
  maxIterations: 15,
});
```
`runAgent(agent, input, ctx)` wraps the tool runner. It emits `agent.started`, `agent.thinking`, `tool.called`, `tool.result`, `agent.output` and `agent.finished`/`agent.failed` events, records usage and cost, and validates the final output against the schema (one repair turn on failure).

### 5.1 Theme discovery without embeddings
Serverless bundles can't carry PyTorch or a local embedding model, so themes are built in two passes:
1. **Define:** the Analyst samples ~150–200 reviews (stratified by rating and week), searches for patterns, and drafts ≤ 5 themes with inclusion rules.
2. **Classify:** `classify_reviews` sends batches of ~100 reviews to Claude with the theme definitions and gets back `{review_id, theme_id}` pairs as structured output. Code aggregates count, share, average rating, negative share and recency. If "Other" is over 15% or two themes overlap heavily, the Analyst revises the definitions and reclassifies (at most once).

Ranking (code): `score = share × (1 + neg_share) × recency_weight`, top 3 `[RI-2]`.

### 5.2 Fee grounding
- `list_known_fees` returns the curated **source library** (DB table, seeded from `data/sources.seed.json`): fee topics → official URLs + key facts.
- The Explainer Writer may use the Claude server tools `web_search_20260209` / `web_fetch_20260209` with **`allowed_domains` set to the official allow-list**, to confirm current figures. The writer cites by source ID or fetched URL. Code checks every URL against the allow-list `[FE-4]`.
- `last_checked` = the date the cited pages were fetched (or the library entry's verified date).
- If the detected fee has no source in the library and none can be fetched from allowed domains, the run moves to `NEEDS_ATTENTION`. It never ships an ungrounded explainer.

## 6. MCP Design

```
 Approval API route ──▶ MCP Executor ──(MCP client, Streamable HTTP, bearer token)──▶ /api/mcp (MCP server)
                                                                                       │
                                                       tools/list → [append_to_doc, create_email_draft]
                                                       tools/call → writes doc_entries / email_drafts
```

| Aspect | Design |
|---|---|
| Server | Route handler `app/api/mcp/route.ts` using the official MCP TypeScript SDK (Streamable HTTP, stateless mode). Registers **exactly two tools**, with Zod input schemas matching PRD §9.2 and §9.3. |
| Auth | Requires `Authorization: Bearer ${MCP_INTERNAL_TOKEN}`. Only the server-side MCP client has the token; it's never sent to the browser `[MCP-8]`. |
| Client | `lib/mcp/client.ts` connects per call, runs `tools/list` (logged, and asserts no unexpected tools), then `tools/call`. 30 s timeout. |
| `append_to_doc` | Inserts a row in `doc_entries` (append-only; unique `(week_of)` unless `allow_duplicate: true`, set only after the operator confirms `[MCP-4]`). Returns `{ entry_id, url: "/pulse-log#<week>" }`. |
| `create_email_draft` | Inserts a row in `email_drafts` with `status = 'draft'`. **There is no send tool, route or status transition.** Returns `{ draft_id, url: "/drafts/<id>" }`. |
| Logging | The client logs every request and response (`mcp_calls` table) → MCP Tool-Call Log on the run page `[MCP-7]`. |
| Swap later | Google Docs / Gmail (drafts only) can replace the tool bodies behind the same MCP tool names. Nothing else changes. |

**Approval binding:** each approval stores a SHA-256 of the canonical JSON payload. The MCP Executor recomputes it right before `tools/call` and refuses if it differs. An edit creates a new proposal version, which must pass validation and be approved again.

## 7. Data Model (Postgres, Drizzle)

```
reviews            id, source(play|app|csv), source_review_id, date, rating, text_scrubbed,
                   app_version, fetched_at                     UNIQUE(source, source_review_id)
runs               id, trigger(cron|manual), state, window_start, window_end, review_count,
                   started_at, finished_at, cost_usd, error   (partial unique: one active run)
run_reviews        run_id, review_id, theme_id                 (classification snapshot)
artifacts          run_id, kind(collection|themes|fee|quotes|insights|pulse|explainer|qa|proposal),
                   version, json, created_at
agent_events       id, run_id, seq, agent_id, type, payload_json, created_at     INDEX(run_id, seq)
llm_usage          run_id, agent_id, model, input_tokens, output_tokens, cache_read_tokens, cost_usd
proposals          id, run_id, action(doc|email), version, payload_json, payload_sha256,
                   validation_json, status(pending|approved|rejected|superseded|executed|failed)
approvals          id, proposal_id, decision(approved|rejected), payload_sha256, decided_at, actor
mcp_calls          id, run_id, proposal_id, tool, request_json, response_json, ok, duration_ms, created_at
doc_entries        id, week_of, run_id, entry_json, created_at                    (MCP-backed doc)
email_drafts       id, run_id, to, subject, body_markdown, status('draft'), created_at
sources            id, fee_topic, url, title, publisher, facts_json, verified_at
```

**Event types** (`agent_events.type`): `run.state`, `agent.started`, `agent.thinking`, `tool.called`, `tool.result`, `agent.output`, `agent.handoff`, `agent.finished`, `agent.failed`, `qa.revision_requested`, `approval.requested`, `approval.decided`, `mcp.call`, `warning`.

TypeScript types are generated from the Zod schemas in `lib/schemas.ts`. One schema defines each contract (agent output, artifact JSON, MCP tool input).

## 8. Live Workflow View

| Element | Source | Notes |
|---|---|---|
| Agent graph (React Flow) | Static graph definition + latest `agent_events` per agent | Node badge: idle / running / waiting / done / failed (text + color). Agents vs. tool steps styled differently `[AG-8]`. Edges light up on handoff. |
| Timeline | `agent_events` ordered by `seq` | Thinking summaries, tool calls (expandable input/output JSON, truncated with "show more"), outputs, QA revisions |
| Agent card | `llm_usage` + events | Model, tokens, duration, cost `[AG-7]` |
| Approval banner | `run.state = AWAITING_APPROVAL` | Link to the approval page |
| MCP log | `mcp_calls` | Request/response pairs |

**Live updates:** the page polls `GET /api/runs/[id]/events?after=<seq>` every 1.5 s while the run is active (cheap and serverless-friendly; avoids long-lived connections). Polling stops at a terminal or waiting state. **Replay** `[AG-6]` reuses the same component and steps through stored events with a speed control.

Event payloads hold scrubbed review snippets only, never secrets. Large tool results are stored truncated, with a hash.

## 9. Scheduling & Triggers

| Trigger | Mechanism | Auth |
|---|---|---|
| Weekly | `vercel.json` cron → `GET /api/cron/weekly` (default `30 3 * * 1` = Monday 09:00 IST) | Vercel sends `Authorization: Bearer ${CRON_SECRET}`; the route checks it |
| Run now | `POST /api/runs` from the dashboard | Admin session; rate limit (max 5 manual runs/day) |
| CSV upload | `POST /api/reviews/import` | Admin session; size limit; schema validation |
| Approve / reject / edit | `POST /api/proposals/[id]/decision` | Admin session; CSRF-protected |

Both the cron and Run now start the same workflow.

## 10. Security

| Threat | Control |
|---|---|
| Anyone with the public URL triggers costly runs or approvals | Admin passcode → signed, HTTP-only, SameSite=strict session cookie; all mutations check it; per-day run cap |
| Spoofed cron calls | `CRON_SECRET` bearer check |
| Direct calls to the MCP server | `MCP_INTERNAL_TOKEN` bearer check; tool list fixed to two tools |
| A prompt-injected review triggers actions | Agents have no side-effect tools; Publisher tools only queue proposals; MCP runs only from approved, hash-bound payloads |
| An email is sent | No send tool, route, provider or status exists |
| Made-up quotes, facts or URLs | Verbatim check tool; code-computed numbers; allow-listed sources; QA Critic + final validators |
| PII exposure (reviews are shown publicly) | PII scrubbed before storage; only scrubbed text is shown or sent to the LLM |
| Secret leakage | Vercel env vars; server-only modules; nothing secret in client bundles or event payloads |
| Brute-forcing the passcode | Rate limit on the login route; constant-time comparison |
| Dependency risk | Small dependency set; lockfile committed; `npm audit` in CI |

Applicable OWASP ASVS 5.0 areas (per `code-quality.md`): authentication (passcode session), session management, access control (admin-only mutations), input validation (CSV, API bodies), and output encoding (Markdown rendered with sanitization). IDs and evidence get recorded in the README's security section at M6.

## 11. Platform Limits & Budget

*Check these against current Vercel and Anthropic docs at build time; plans change.*

**Target plan: Vercel Hobby.**

| Constraint | Design response |
|---|---|
| Function max duration on Hobby (≈ 300 s with Fluid compute; verify) | **Budget each step at ≤ 240 s.** Each workflow step is one agent; the Theme Analyst is split into a *define* step plus **one step per classification batch** (~100 reviews each); collection is split per source; tool iterations are capped per agent. Steps that approach the budget save partial results and continue in a follow-up step. |
| Function bundle size (≈ 250 MB unzipped) | No ML libraries; Claude handles classification; scrapers are small |
| Cron on Hobby: limited number of jobs, at most once per day, timing precise only to the hour | One weekly job (`30 3 * * 1` UTC = Monday 09:00 IST); it may fire any time from 09:00 to 09:59 IST. The UI shows the actual start time. |
| Hobby is for personal, non-commercial use | Fits an educational project shared for review |
| Workflow DevKit limits on Hobby (verify) | If its step or run quotas don't fit, use the DB step-machine fallback (ADR-5) |
| Ephemeral filesystem | All state in Postgres; downloads generated on request |
| LLM cost | Expected per run: ~10–20 LLM calls, of which classification is the largest (~2k reviews ≈ 100–150k input tokens). Target < $2 per run, shown per run; per-run token budget enforced |

## 12. Configuration

| Where | Keys |
|---|---|
| Vercel env (secret) | `ANTHROPIC_API_KEY`, `DATABASE_URL`, `ADMIN_PASSCODE_HASH`, `SESSION_SECRET`, `CRON_SECRET`, `MCP_INTERNAL_TOKEN` |
| `config/app.ts` (committed) | Play Store app ID and App Store app ID (verify), sources enabled, window weeks (12), min fee mentions N (5), fee keyword families, domain allow-list, tone blocklist, per-agent model / effort / max iterations, run token budget, manual run daily cap, email placeholder recipients, schedule label |
| `prompts/*.md` (committed) | One versioned system prompt per agent |

## 13. Repository Layout

```
groww-weekly-pulse-review/
├── README.md
├── package.json / package-lock.json / tsconfig.json
├── vercel.json                     # cron definition
├── drizzle.config.ts / drizzle/    # migrations
├── app/
│   ├── page.tsx                    # dashboard
│   ├── runs/page.tsx               # run history
│   ├── runs/[id]/page.tsx          # live workflow view + outputs + MCP log
│   ├── runs/[id]/approve/page.tsx  # approval page
│   ├── pulse-log/page.tsx          # MCP-backed doc
│   ├── drafts/page.tsx             # MCP-backed email drafts
│   ├── reviews/page.tsx            # browse / import / export
│   ├── about/page.tsx              # how it works
│   └── api/
│       ├── cron/weekly/route.ts
│       ├── runs/route.ts                    # POST run now
│       ├── runs/[id]/events/route.ts        # polling
│       ├── proposals/[id]/decision/route.ts # approve / reject / edit
│       ├── reviews/import/route.ts
│       ├── reviews/export/route.ts
│       ├── auth/route.ts                    # passcode login/logout
│       └── mcp/route.ts                     # MCP server
├── lib/
│   ├── workflow/run.ts             # "use workflow" orchestration
│   ├── agents/                     # one file per agent + runAgent()
│   ├── tools/                      # agent tools (read-only / propose)
│   ├── collect/                    # play + app store fetchers, cleaning, PII scrub
│   ├── validate/                   # §10 checks (shared by QA tool + approval gate)
│   ├── mcp/                        # server tool impls + client
│   ├── events.ts                   # event emit + read
│   ├── schemas.ts                  # Zod contracts
│   ├── db/                         # Drizzle schema + queries
│   └── auth.ts
├── components/                     # WorkflowGraph, Timeline, AgentCard, ApprovalPanel, ...
├── prompts/                        # agent system prompts
├── data/sources.seed.json          # curated source library
├── deliverables/                   # committed copies: pulse.md, reviews_sample.csv, screenshots
├── tests/                          # unit, integration, e2e
└── docs/
    ├── problemstatement.txt
    ├── PRD.md
    ├── architecture.md
    ├── implementation.md
    └── code-quality.md
```

## 14. Testing Strategy

| Layer | What | How |
|---|---|---|
| Unit | PII scrub, cleaning, ranking, every validator, payload hashing, Markdown renderers | Vitest; fixed clock |
| Agent tools | Each tool's DB queries and outputs | Vitest against a test Postgres (or PGlite) |
| Agents | Loop handling, schema repair, max-iteration stop, refusal handling, event emission | `FakeClaude` replaying recorded responses (including invalid output and refusals) |
| Workflow | State transitions, parallel branches, QA revision loop, `NEEDS_ATTENTION` paths, approval pause and resume | Workflow test harness or the DB step-machine fallback with fakes |
| Approval + MCP | Reject → no MCP call; hash mismatch → refused; duplicate week → confirmation; `tools/list` returns exactly 2 tools; no send path | Integration tests against `/api/mcp` with a test token |
| Auth | Every mutating route rejects calls without an admin session; cron route rejects calls without the secret | Route tests |
| E2E | Seed CSV → Run now → watch states → approve both → Pulse Log + Draft exist | Playwright against a preview deploy, using the fake LLM, plus one real-LLM smoke run before sharing |
| Accessibility | Keyboard navigation, labels, status text | Playwright + axe |

Tests control time, randomness and remote responses so they are deterministic `[code-quality: Testing]`.

## 15. Requirement Traceability

| PRD | Implemented in | Verified by |
|---|---|---|
| RC-1..8 | `api/cron`, `api/runs`, `lib/collect`, `api/reviews/*` | collection + auth tests |
| CL-1..2 | `lib/collect/clean.ts`, `pii.ts` | unit |
| RI-1, RI-2 | Theme Analyst + `classify_reviews`, ranking | unit (ranking), validators |
| RI-3 | Quote Curator + `verify_quote` | verbatim validator |
| RI-4, RI-5 | Fee Investigator + `keyword_scan` | fee-linkage validator |
| RI-6 | tools compute all stats | code review + unit |
| WP-1..5 | Pulse Writer, renderer | pulse validator |
| FE-1..6 | Explainer Writer, source library, allow-list | explainer + tone validators |
| AG-1..8 | `lib/agents`, `lib/workflow`, `lib/events`, `components/Workflow*` | workflow tests, E2E |
| AP-1..7 | approval page, `api/proposals/*`, workflow hook | approval tests |
| MCP-1..8 | `api/mcp`, `lib/mcp` | MCP integration tests |

## 16. Architecture Decision Records

**ADR-1: Agents propose, humans approve, code executes.**
Agents get only read or propose tools. Real MCP calls run in the approval handler using hash-bound payloads. *Consequence:* the approval gate is enforced by the structure of the code, not by prompting, and it stays easy to audit.

**ADR-2: Web approval page, passcode-protected.**
It replaces the CLI and Streamlit options. It meets `[AP-1..5]` and works for remote mentors.

**ADR-3: An in-app MCP server with simulated targets.**
It shows real MCP (client ↔ server over Streamable HTTP) with no Google OAuth, and it's safe on a public link. The same tool names can later point at Google Docs and Gmail drafts.

**ADR-4: LLM classification instead of embeddings.**
Serverless size limits rule out local embedding models. Two-pass define-then-classify keeps counts computed in code and lets the Analyst iterate.

**ADR-5: Vercel Workflow for durable steps and the approval pause.**
Durable steps fit serverless time limits, and the hook provides a clean human-in-the-loop pause. It has a DB step-machine fallback behind an `Orchestrator` interface.

**ADR-6: Self-hosted agent loops (tool runner) instead of Claude Managed Agents.**
Managed Agents would host the loop, scheduling and tool confirmations for us, and would suit a long-running autonomous agent. Here, though, the tools are mostly database queries that live in our app; the UI needs every step in our own event log; and the workflow has a fixed, code-enforced shape. Running the tool runner inside Vercel steps keeps all of that in one place. *Revisit* if the agents need sandboxed code execution or much longer autonomous sessions.

**ADR-7: Polling, not WebSockets, for the live view.**
It's simple, stateless and serverless-friendly. A 1.5 s interval meets `[AG-5]`.

## 17. Open Items

**Resolved:** both app stores; Monday 09:00 IST (`30 3 * * 1` UTC); Vercel Hobby (step budget ≤ 240 s, see §11).

| Item | Impact |
|---|---|
| Workflow DevKit availability, API and Hobby quotas | Use Workflow (ADR-5) or the DB step-machine fallback |
| Groww store app IDs | Confirm the Play Store package and App Store ID before M2 |
| Actual Hobby function limit at build time | Adjust the per-step budget (§11) if Vercel's limits differ |
