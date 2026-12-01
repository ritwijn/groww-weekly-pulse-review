# Architecture: Groww Weekly Pulse & Fee Clarifier

| Field | Value |
|---|---|
| Status | v4 (live Vercel app, weekly schedule, multi-agent workflow, Claude Opus 5.5, optional Google targets) |
| Last updated | 2026-11-29 |
| Derived from | [`docs/PRD.md`](PRD.md) |
| Coding standards | [`docs/code-quality.md`](code-quality.md) |

This document describes **how** the system in the PRD is built: its components, the agent team, data flow, contracts, and the controls that enforce the PRD's guarantees (grounded output, length limits, approval before any MCP action, and no email ever sent). Requirement IDs in brackets (e.g. `[RI-3]`) point back to the PRD.

---

## 1. Context

```
   Visitors (public, read-only)         Admin (passcode)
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
| Claude API (Opus 5.5; Groq selectable per agent) | All agents and classification | Output is **untrusted until validated** |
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
| 5 | **Explainer Writer** | agent | Write the ≤ 6-bullet sourced explainer | `get_source_library`, `fetch_official_page` (allow-listed domains only) | `FeeExplainer` |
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

## 5. Agent Runtime (provider-neutral; Claude Opus 5.5)

**Provider choice:** all agents run on **Claude Opus 5.5**, billed to a separate Anthropic workspace with a spend limit. Groq stays wired in as a second provider and can be selected **per agent** in config. Agents never import a provider SDK directly; they go through one model layer.

**Model layer:** the **Vercel AI SDK** (`ai`) with the `@ai-sdk/groq` and `@ai-sdk/anthropic` providers. `lib/llm/models.ts` maps `{ provider, model }` from config to a model instance. If an agent is configured for a provider whose key is missing, the run fails at the start with a clear message instead of halfway through. *(Exact AI SDK APIs are checked against the installed package in P3.)*

### 5.1 Models (verified 2026-11-30)

| Use | Provider / model | Settings |
|---|---|---|
| Theme Analyst, Fee Investigator, Pulse Writer, Explainer Writer, QA Critic | `anthropic` / `claude-opus-5-5` | Adaptive thinking (summarized, shown in the live view); effort `high`; 16k max output; 12-step cap |
| Quote Curator, Publisher | `anthropic` / `claude-opus-5-5` | Effort `medium` |
| Review classification batches | `anthropic` / `claude-opus-5-5` | Effort `low`; batches of 50; strict structured output |

Measured on a full run with a 1,500-review sample: about 7 minutes of agent time, ~270k tokens, ~$1.90. Classifying every review with 4+ words (~3,400) is expected to take ~10 minutes and cost ~$3–3.50.

Why not Groq: on Groq's free tier (8k tokens/min) a run took about 45 minutes and needed checkpoint/resume around rate-limit waits. The checkpointing stays (it also covers Anthropic 429s), and Groq remains selectable per agent.

Constraints that shape the design:
- **Thinking blocks are bound to the conversation.** Claude's history must stay append-only, so old tool results are trimmed only for Groq, never for Anthropic.
- **Agents return results through a submit tool** (below), so tool use and structured output never have to be combined in one call.
- **Every call goes through a token-aware rate limiter** that reads both Anthropic and Groq rate-limit headers.

### 5.2 Agent loop

`runAgent(agent, input, ctx)` in `lib/agents/runAgent.ts`:

| Setting | Value | Why |
|---|---|---|
| Loop | AI SDK multi-step tool calling, capped at `maxIterations` steps (default 15) | Bounded agent loops |
| Final output | Each agent has a **`submit_<output>` tool** whose input schema is the agent's Zod output schema. The loop ends when the agent calls it. Arguments are validated with Zod; on failure the validation errors go back as the tool result and the agent retries (max 2). | Works on every provider, with tools and streaming; no reliance on `response_format` |
| Reasoning | Claude's summarized adaptive thinking (or gpt-oss reasoning text on Groq) → `agent.thinking` events | Live view "thinking" lines `[AG-5]` |
| Effort | `effort` on Claude; `reasoning_effort` on gpt-oss. Set per agent in config | Same knob, provider-mapped |
| Sampling | Provider defaults; low temperature where the provider allows it | Determinism comes mainly from schemas and code-side counting |
| Rate limiting | `lib/llm/rateLimiter.ts`: reads the `x-ratelimit-*` headers, tracks tokens per minute and per day per model in Postgres, waits before calling when near the limit, and honours `retry-after` on 429 | Runs survive rate limits without restarting agents |
| Refusals / errors | Provider errors become `agent.failed` with the reason; transient errors (429, 5xx, timeouts) retried with backoff | A bad call doesn't crash the run |
| Limits | Per-agent `maxIterations`; per-run token budget; 120 s timeout per call | Bounds cost, time and runaway loops |

**Untrusted text handling:** review text reaches agents only through tool results, wrapped in `<review id="…">` tags. The system prompts state that review content is data, not instructions. Agents hold no side-effect tools (Principle 2).

**Agent definition shape** (one file per agent in `lib/agents/`):
```ts
export const themeAnalyst = defineAgent({
  id: "theme-analyst",
  name: "Theme Analyst",
  promptFile: "prompts/theme-analyst.md",       // versioned
  tools: [getReviewStats, sampleReviews, searchReviews, classifyReviews, getThemeStats],
  output: ThemeSetSchema,                       // Zod → submit_theme_set tool
  // provider, model, effort, maxIterations come from config/app.ts
});
```
`runAgent` emits `agent.started`, `agent.thinking`, `tool.called`, `tool.result`, `agent.output` and `agent.finished`/`agent.failed` events, and records usage per call (tokens always; cost from a per-model price table, $0 on Groq's free tier).

### 5.3 Theme discovery without embeddings
Serverless bundles can't carry an embedding model, so themes are built in two passes:
1. **Define:** the Analyst samples ~150–200 reviews (stratified by rating and week), searches for patterns, and drafts ≤ 5 themes with inclusion rules.
2. **Classify:** `classify_reviews` sends batches to the classification model (Claude Opus 5.5, low effort) with the theme definitions and gets back `{review_id, theme_id}` pairs as strict JSON-schema output. Code aggregates count, share, average rating, negative share and recency. If "Other" is over 15% or two themes overlap heavily, the Analyst revises the definitions and reclassifies (at most once).
3. **Review filter** (`lib/analysis/review-filter.ts`): a review is analyzed only if it has at least `minWordsForThemes` (4) real words (emoji and punctuation don't count), at least 3 different words, and at least one word outside a generic praise/filler list ("good", "best", "easy", "app", "trading", common Hinglish praise). Excluded reviews (about 73%, avg 4.8★) stay in the run's review set and in the totals but are not classified or quoted. The run records `reviewCount`, `analyzedCount`, `excludedShortCount`, `excludedGenericCount` and the excluded reviews' average rating; the UI shows "N analyzed · M excluded" and the breakdown.
4. **Volume cap:** all analyzable reviews are classified; as a safety cap, at most `maxReviewsToClassify` (6,000) are classified per run. If the window holds more, a stratified sample (by week and rating) is classified and the UI labels the shares as **estimates from a sample of N**. Counts are still computed in code.

Ranking (code): `score = share × (1 + neg_share) × recency_weight`, top 3 `[RI-2]`.

### 5.4 Fee grounding
- `list_known_fees` returns the curated **source library** (DB table, seeded from `data/sources.seed.json`): fee topics → official URLs + key facts.
- The Explainer Writer has a **`fetch_official_page(url)`** tool: our own fetcher, which only fetches URLs on the official-domain allow-list, strips HTML to text, caps the size, and records the fetch time. (Provider-hosted web search is not used because it can't be restricted to official domains.)
- The writer cites by source ID or fetched URL. Code checks every URL against the allow-list `[FE-4]`.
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
| Server | Route handler `app/api/mcp/route.ts` using the official MCP TypeScript SDK v2 (`@modelcontextprotocol/server`, `createMcpHandler` with a per-request `McpServer`). Registers **exactly two tools**, with Zod input schemas matching PRD §9.2 and §9.3. |
| Auth | Requires `Authorization: Bearer ${MCP_INTERNAL_TOKEN}`. Only the server-side MCP client has the token; it's never sent to the browser `[MCP-8]`. |
| Client | `lib/mcp/client.ts` (`@modelcontextprotocol/client`, Streamable HTTP) connects per call, runs `tools/list` (logged; fails closed unless the list is exactly the two tools), then `tools/call`. 30 s timeout. |
| `append_to_doc` | Inserts a row in `doc_entries` (append-only; unique `(week_of)` unless `allow_duplicate: true`, set only after the operator confirms `[MCP-4]`). Then, if Google is connected, appends the entry as text to the end of the Google Doc (`documents.batchUpdate` / `insertText`) and stores the link. Returns `{ entry_id, url, google_doc_url? \| google_doc_error? }`. |
| `create_email_draft` | Inserts a row in `email_drafts` with `status = 'draft'`. Then, if Google is connected, creates a Gmail draft (`users/me/drafts`, RFC 2822, UTF-8) and stores the link. **There is no send tool, route or status transition**; a test pins the only Gmail endpoint to drafts.create. Returns `{ draft_id, url, gmail_draft_url? \| gmail_draft_error? }`. |
| Logging | The client logs every request and response (`mcp_calls` table) → MCP Tool-Call Log on the run page `[MCP-7]`. |
| Google (optional) | `lib/google/client.ts`, plain `fetch` to Google REST APIs with a refresh token (scopes `documents`, `gmail.compose`). Google is a **mirror**: the in-app write happens first, and a Google failure is returned in the tool result without undoing it. `npm run google:auth` performs the one-time sign-in and writes the refresh token to `.env` without printing it. |
| Contract check | `contractViolations()` validates every proposal against the tool's Zod input schema when it is created or edited; violations block approval `[MCP-10]`. |

**Approval binding:** each approval stores a SHA-256 of the canonical JSON payload. The MCP Executor recomputes it right before `tools/call` and refuses if it differs. An edit creates a new proposal version, which must pass validation and be approved again.

## 7. Data Model (Postgres, Drizzle)

```
reviews            id, source(play_store|app_store), source_review_id, dataset(seed|scraped), date, rating,
                   text_scrubbed, app_version, fetched_at                     UNIQUE(source, source_review_id)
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
| Agent graph (CSS columns; no graph library) | Static graph definition (`components/workflow/graph-model.ts`) folded over `agent_events` | Node badge: idle / running / waiting / done / failed (text + color). Agents vs. tool steps styled differently `[AG-8]`. Edges light up on handoff. |
| Timeline | `agent_events` ordered by `seq` | Thinking summaries, tool calls (expandable input/output JSON, truncated with "show more"), outputs, QA revisions |
| Agent card | `llm_usage` + events | Model, tokens, duration, cost `[AG-7]` |
| Approval banner | `run.state = AWAITING_APPROVAL` | Plain status line (§8.1) + link to the approval page |
| MCP log | `mcp_calls` | Request/response pairs |

**Live updates:** the page polls `GET /api/runs/[id]/events?after=<seq>` every 1.5 s while the run is active (cheap and serverless-friendly; avoids long-lived connections). Polling stops at a terminal or waiting state. **Playback** `[AG-6]` reuses the same component and steps through stored events, paced from their recorded timestamps (long waits capped, total compressed to about a minute), with 1×/2×/4× speed. **Run now for visitors** `[AG-7]`: `/run` redirects to the latest run with outputs and starts playback; no run, event or LLM call is created. Admins get a real run after a cost confirmation.

**Graph:** SVG fork and join connectors (Collector → both tracks; both tracks → QA Critic) coloured from node state: dashed grey idle, flowing indigo while the next node runs, emerald when done, amber at the human gate. Running nodes pulse; clicking a node opens a side drawer with that node's thinking and tool calls. Motion respects `prefers-reduced-motion`.

Event payloads hold scrubbed review snippets only, never secrets. Large tool results are stored truncated, with a hash.

### 8.1 Status language & summary line `[UX-1..3, AP-8]`

- **One mapping, used everywhere:** `lib/ui/status.ts` exports `describeRun(run, proposals) → { headline, detail }`. It turns the run state plus each proposal's status into a plain sentence (PRD UX-2). The dashboard, run header, runs table and approval banner all use it, so wording never drifts. The raw state is kept in a tooltip.
- **Data summary line:** `lib/queries/summary.ts` runs one query for total reviews, counts per source, the current window's dates, and the latest collection time. It's rendered on the dashboard behind a `<Suspense>` boundary (database read at request time).
- **Confirmation sentences:** `lib/ui/confirm.ts` exports `docConfirmation(payload)` and `emailConfirmation(payload)`. They build the AP-8 sentence from the **same proposal payload** that gets hashed and sent to MCP, so the words can't disagree with the action. The approval page shows the sentence above each Approve button and recomputes it after an edit.
- **Tests:** unit tests cover every state/proposal combination in `describeRun` and the confirmation builders (recipients, subject, dates).

## 9. Scheduling & Triggers

| Trigger | Mechanism | Auth |
|---|---|---|
| Weekly | `vercel.json` cron → `GET /api/cron/weekly` (default `30 3 * * 1` = Monday 09:00 IST) | Vercel sends `Authorization: Bearer ${CRON_SECRET}`; the route checks it |
| Run now | `POST /api/runs` from the dashboard | Admin session; rate limit (max 5 manual runs/day) |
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

Applicable OWASP ASVS 5.0 areas (per `code-quality.md`): authentication (passcode session), session management, access control (admin-only mutations), input validation (API bodies, scraped review data), and output encoding (Markdown rendered with sanitization). IDs and evidence get recorded in the README's security section at M6.

## 11. Platform Limits & Budget

*Check these against current Vercel and Anthropic docs; plans and limits change.*

**Target plan: Vercel Hobby.**

| Constraint | Design response |
|---|---|
| Function max duration on Hobby (≈ 300 s with Fluid compute; verify) | **Budget each step at ≤ 240 s.** Each workflow step is one agent; the Theme Analyst is split into a *define* step plus **one step per classification batch** (~100 reviews each); collection is split per source; tool iterations are capped per agent. Steps that approach the budget save partial results and continue in a follow-up step. |
| Function bundle size (≈ 250 MB unzipped) | No ML libraries; the LLM handles classification; scrapers are small |
| Cron on Hobby: limited number of jobs, at most once per day, timing precise only to the hour | One weekly job (`30 3 * * 1` UTC = Monday 09:00 IST); it may fire any time from 09:00 to 09:59 IST. The UI shows the actual start time. |
| Hobby is for personal, non-commercial use | Fits an educational project shared for review |
| Workflow DevKit limits on Hobby (verify) | If its step or run quotas don't fit, use the DB step-machine fallback (ADR-5) |
| Ephemeral filesystem | All state in Postgres; downloads generated on request |
| Anthropic rate limits (the workspace's tier; Opus 5.5 limits are far above one run's needs) | A token-aware rate limiter reads the `anthropic-ratelimit-*` headers, paces calls and honours `retry-after`. Waits longer than a few seconds happen *between* workflow steps using the workflow's `sleep()`, so no function time is burned waiting; agents resume from checkpoints. All reviews with 4+ words are classified (safety cap 6,000, §5.3). A full run takes about 10 minutes. Manual runs capped at 2 per day. |
| LLM cost | About $1.90 per run on Claude Opus 5.5. Tokens and cost are tracked per agent and shown per run; a per-run token budget is enforced. Only admins can start runs (max 2 manual per day); visitors' Run now plays back the latest run at no cost. |

## 12. Configuration

| Where | Keys |
|---|---|
| Vercel env (secret) | `ANTHROPIC_API_KEY` (required), `GROQ_API_KEY` (optional), `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` / `GOOGLE_REFRESH_TOKEN` / `GOOGLE_DOC_ID` (optional, all four for Google targets), `DATABASE_URL`, `ADMIN_PASSCODE_HASH`, `SESSION_SECRET`, `CRON_SECRET`, `MCP_INTERNAL_TOKEN` |
| `config/app.ts` (committed) | Play Store app ID and App Store app ID, sources enabled, window weeks (12), min fee mentions N (5), min words for themes (4), max reviews to classify (6,000 safety cap), fee keyword families, domain allow-list, tone blocklist, per-agent provider / model / effort / max iterations, classification provider / model, run token budget, manual run daily cap (2), email placeholder recipients, schedule label |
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
│   ├── reviews/page.tsx            # browse + CSV downloads (no upload)
│   ├── about/page.tsx              # how it works
│   └── api/
│       ├── cron/weekly/route.ts
│       ├── runs/route.ts                    # POST run now
│       ├── runs/[id]/events/route.ts        # polling
│       ├── proposals/[id]/decision/route.ts # approve / reject / edit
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
├── data/reviews.seed.csv           # initial dataset (PII-scrubbed), loaded by `npm run db:seed`; also downloadable
├── deliverables/                   # committed copies: pulse.md, reviews_analyzed.csv, screenshots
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
| Agents | Loop handling, schema repair, max-iteration stop, refusal handling, event emission | A fake model (AI SDK mock provider) replaying recorded responses, including invalid submit-tool arguments, 429s and errors |
| Workflow | State transitions, parallel branches, QA revision loop, `NEEDS_ATTENTION` paths, approval pause and resume | Workflow test harness or the DB step-machine fallback with fakes |
| Approval + MCP | Reject → no MCP call; hash mismatch → refused; duplicate week → confirmation; `tools/list` returns exactly 2 tools; no send path | Integration tests against `/api/mcp` with a test token |
| Auth | Every mutating route rejects calls without an admin session; cron route rejects calls without the secret | Route tests |
| E2E | Seed dataset → Run now → watch states → approve both → Pulse Log + Draft exist | Playwright against a preview deploy, using the fake LLM, plus one real-LLM smoke run before sharing |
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
| AP-1..8 | approval page, `api/proposals/*`, workflow hook, `lib/ui/confirm.ts` | approval tests, confirmation-builder unit tests |
| UX-1..3 | `lib/ui/status.ts`, `lib/queries/summary.ts`, dashboard | status-mapping unit tests, E2E |
| MCP-1..8 | `api/mcp`, `lib/mcp` | MCP integration tests |

## 16. Architecture Decision Records

**ADR-1: Agents propose, humans approve, code executes.**
Agents get only read or propose tools. Real MCP calls run in the approval handler using hash-bound payloads. *Consequence:* the approval gate is enforced by the structure of the code, not by prompting, and it stays easy to audit.

**ADR-2: Web approval page, passcode-protected.**
It replaces the CLI and Streamlit options. It meets `[AP-1..5]` and works for remote reviewers and visitors.

**ADR-3: An in-app MCP server, with Google as an optional mirror.**
It shows real MCP (client ↔ server over Streamable HTTP) and works on a public link with no Google setup. When Google credentials are added, the same two tools also write to a real Google Doc and Gmail drafts, so reviewers can see real targets without the in-app record depending on Google.

**ADR-4: LLM classification instead of embeddings.**
Serverless size limits rule out local embedding models. Two-pass define-then-classify keeps counts computed in code and lets the Analyst iterate.

**ADR-5: Vercel Workflow for durable steps and the approval pause.**
Durable steps fit serverless time limits, and the hook provides a clean human-in-the-loop pause. It has a DB step-machine fallback behind an `Orchestrator` interface.

**ADR-6: Self-hosted agent loops instead of a hosted agent platform.**
Hosted agent platforms (e.g. Claude Managed Agents) would run the loop, scheduling and tool confirmations for us. Here, though, the tools are mostly database queries that live in our app; the UI needs every step in our own event log; the workflow has a fixed, code-enforced shape; and the default provider is Groq. Running the loops inside Vercel workflow steps keeps all of that in one place.

**ADR-9: Claude Opus 5.5 for all agents (supersedes ADR-8, "Groq by default").**
*Context:* on Groq's free tier a full run took about 45 minutes, with frequent rate-limit waits and tool-argument rejections; Mistral's free tier wasn't available for the account. *Decision:* all agents and classification use Claude Opus 5.5 through the same provider-neutral model layer, billed to a separate Anthropic workspace with a spend limit. *Consequence:* runs take about 7 minutes and cost about $1.90; to protect the budget, only admins start runs and visitors' Run now plays back the latest run.

**ADR-7: Polling, not WebSockets, for the live view.**
It's simple, stateless and serverless-friendly. A 1.5 s interval meets `[AG-5]`.

## 17. Open Items

**Resolved:** both app stores; Monday 09:00 IST (`30 3 * * 1` UTC); Vercel Hobby (step budget ≤ 240 s, see §11).

| Item | Impact |
|---|---|
| Workflow DevKit availability, API and Hobby quotas | Use Workflow (ADR-5) or the DB step-machine fallback |
| Actual Hobby function limit at build time | Adjust the per-step budget (§11) if Vercel's limits differ |
| LLM spend | Separate Anthropic workspace with a spend limit; admin-only runs; visitor playback |
| Google token expiry (OAuth apps in Testing mode issue refresh tokens that expire after 7 days) | Publish the OAuth consent screen, or rerun `npm run google:auth`; Google failures never block the in-app write |
