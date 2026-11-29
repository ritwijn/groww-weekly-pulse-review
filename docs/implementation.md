# Implementation Plan: Groww Weekly Pulse & Fee Clarifier

| Field | Value |
|---|---|
| Status | Draft v1 |
| Last updated | 2026-11-29 |
| Derived from | [`docs/architecture.md`](architecture.md) · [`docs/PRD.md`](PRD.md) |
| Coding standards | [`docs/code-quality.md`](code-quality.md) |
| Target | Next.js + TypeScript on Vercel Hobby · Neon Postgres · Claude Opus 5.5 |

This is the build plan: what to build, in what order, which files each step touches, and how each step is verified. Section references like `§6` point to `architecture.md`; IDs like `[MCP-3]` point to the PRD.

**How to use this doc:** work through the phases in order. Each phase ends deployed to Vercel and passing its **Definition of Done (DoD)**. Tick tasks off as you go.

---

## 0. Phase Overview

| Phase | Outcome | PRD milestone | Depends on |
|---|---|---|---|
| P0 | Accounts, repo and limits verified | (prereq) | n/a |
| P1 | Skeleton deployed: app, DB, auth, About page | M1 | P0 |
| P2 | Review collection: fetch, clean, store, cron, CSV in and out | M2 | P1 |
| P3 | Agent runtime: `runAgent`, event log, tools framework, fake LLM | M3 (part) | P1 |
| P4 | Agents 1–6 + validators, run end to end up to QA | M3 | P2, P3 |
| P5 | Orchestration: durable workflow, state machine, Run now | M3/M4 | P4 |
| P6 | Live Workflow view + replay | M4 | P3, P5 |
| P7 | Publisher, approval page, MCP server and client, Pulse Log, Drafts | M5 | P5 |
| P8 | Hardening: limits, errors, accessibility, cost, security pass | M6 | P7 |
| P9 | Deliverables + mentor handoff | M7 | P8 |

P3 can start alongside P2. P6 can start once P3's event log exists, using fake events.

---

## P0. Prerequisites & Verification

### Accounts and keys
- [ ] Vercel account (Hobby) linked to GitHub.
- [ ] GitHub repo created; this folder initialized with `git init`, default branch `main`.
- [ ] Neon Postgres added through the **Vercel Marketplace** (this sets `DATABASE_URL` in Vercel automatically). Create a separate Neon branch for local development and tests.
- [ ] Anthropic API key with billing set up; a monthly spend limit set in the Console.

### Verify before writing code (record results in `docs/architecture.md` §17)
| Check | How | Decision it drives |
|---|---|---|
| Hobby function max duration | Vercel docs: Functions → limits | Per-step budget (default ≤ 240 s) |
| Hobby cron limits | Vercel docs: Cron Jobs → usage & pricing | One weekly job is fine; confirm the per-hour precision note |
| Vercel Workflow (DevKit) on Hobby: availability, quotas, current API (`"use workflow"`, `"use step"`, hooks) | Vercel docs + package README | Workflow (ADR-5) vs. DB step-machine fallback |
| Groww Play Store package | Play Store URL `?id=` (expected `com.nextbillion.groww`; confirm) | `config/app.ts` |
| Groww App Store ID | App Store URL `/id<digits>`; confirm | `config/app.ts` |
| Anthropic TS SDK: tool runner, `betaZodTool`, structured outputs, server-side fallback, web search/fetch tool types | SDK README / docs | `lib/agents/runAgent.ts` |
| MCP TS SDK: Streamable HTTP server in a Next.js route handler + client transport | SDK README | `app/api/mcp/route.ts`, `lib/mcp/client.ts` |

### P0 results (verified 2026-11-29)
| Check | Result |
|---|---|
| Hobby function duration | 300 s default = max (Fluid compute). Bundle 250 MB uncompressed. → step budget ≤ 240 s stands. |
| Hobby cron | 100 jobs/project, at most once per day, precision ±59 min (fires within the scheduled hour). Docs note cron jobs are moving to "Schedules"; check for migration notes at P5. |
| Vercel Workflow on Hobby | Available. Hobby includes 50k Workflow Events/month and 1 GB data written; no data retention on Hobby. Per run: 10k steps, 25k events, 50 MB payload. Each step is capped by the function limit (300 s). Package `workflow`; `"use workflow"` / `"use step"`; start with `start()` from `workflow/api`; human pause with `defineHook()` from `workflow` → `.create({ token })` in the workflow, `.resume(token, data)` from a route. Next.js config wrapper: read the package README at P5. |
| Groww Play Store package | `com.nextbillion.groww` (listing title "Groww Stocks, Mutual Fund, IPO") |
| Groww App Store ID | `1404871703` (developer "Billionbrains Garage Ventures Private Limited") |
| Next.js | 16.4.6 with Cache Components + Partial Prefetching on by default: request-time reads (cookies, DB) must sit behind `<Suspense>`. Read `node_modules/next/dist/docs/` before using new APIs. |
| UI kit | shadcn/ui `base-nova` style, built on Base UI (use the `render` prop, not `asChild`). |
| Anthropic and MCP SDK details | Checked from the installed packages at P3 and P7. |

**DoD P0:** accounts ready, the repo exists, and every row above has a recorded answer.

---

## P1. Skeleton Deployed (M1)

### Tasks
1. **Scaffold**
   - `npx create-next-app@latest` with TypeScript, App Router, Tailwind, ESLint, `src/`-less layout (matches §13).
   - Add shadcn/ui (`npx shadcn@latest init`) and these base components: button, card, badge, table, tabs, dialog, textarea, input, toast.
   - Tooling: Prettier, `tsc --noEmit` script, Vitest, Playwright. Scripts: `lint`, `typecheck`, `test`, `test:e2e`, `db:generate`, `db:migrate`, `db:seed`.
2. **Config & env**
   - `config/app.ts`: typed config object (§12) including store IDs, window weeks (12), min fee mentions (5), allow-list, tone blocklist, per-agent model and effort, run token budget, manual run cap (5/day), placeholder recipients, schedule label "Mondays 09:00 IST".
   - `lib/env.ts`: Zod-validated server env (`ANTHROPIC_API_KEY`, `DATABASE_URL`, `ADMIN_PASSCODE_HASH`, `SESSION_SECRET`, `CRON_SECRET`, `MCP_INTERNAL_TOKEN`). Import only from server code (`import "server-only"`).
   - `.env.example` committed; `.env.local` git-ignored.
3. **Database**
   - Drizzle + `@neondatabase/serverless`. `lib/db/schema.ts` containing **all tables from §7** now, so later phases don't need disruptive migrations.
   - Constraints: `reviews UNIQUE(source, source_review_id)`; `doc_entries UNIQUE(week_of)` (partial, where not a confirmed duplicate); partial unique index on `runs` for a single active pre-approval run; `agent_events INDEX(run_id, seq)`.
   - `drizzle/` migrations generated and applied to the Neon dev branch and to production.
4. **Auth (admin passcode)**
   - `lib/auth.ts`: compare the passcode against `ADMIN_PASSCODE_HASH` (scrypt via `node:crypto`, constant-time). Issue a signed session cookie (HMAC with `SESSION_SECRET`; `HttpOnly`, `Secure`, `SameSite=Strict`, 7-day expiry).
   - `app/api/auth/route.ts`: `POST` login, `DELETE` logout. Rate limit: 5 attempts per 15 min per IP (DB-backed counter).
   - `requireAdmin()` helper for route handlers and server actions. `useIsAdmin()` for UI state, used for display only and never trusted.
   - A script, `scripts/hash-passcode.ts`, to generate the hash.
5. **Layout & pages**
   - App shell: header nav (Dashboard, Runs, Pulse Log, Drafts, Reviews, About), an admin login dialog, and a "Read-only view" badge for visitors.
   - `app/about/page.tsx`: how it works. Agent table, workflow diagram (static SVG), where approval happens, MCP explanation, "no email is ever sent". Fee-issue section filled in later.
   - Stub pages for every other route showing an empty state.
6. **Deploy**
   - Connect the repo to Vercel. Set env vars for Production and Preview. Push and confirm the build.
   - `vercel.json` with the cron entry, pointing at a stub route for now:
     ```json
     { "crons": [{ "path": "/api/cron/weekly", "schedule": "30 3 * * 1" }] }
     ```
7. **CI**
   - GitHub Actions: install → lint → typecheck → unit tests → `npm audit --audit-level=high`.

### Tests
- Unit: passcode verification, cookie sign/verify, tampered-cookie rejection.
- Route: login rate limit; `requireAdmin` rejects calls without a session.

**DoD P1:** the public URL loads every page; admin login and logout work; migrations are applied in production; CI is green.

---

## P2. Review Collection (M2)

### Tasks
1. **Fetchers**: `lib/collect/`
   - `playStore.ts`: `google-play-scraper` `reviews({ appId, sort: NEWEST, num, lang: 'en', country: 'in' })` with pagination until reviews are older than the window start or older than the newest stored review.
   - `appStore.ts`: `app-store-scraper` `reviews({ id, country: 'in', sort: RECENT, page })` for pages 1..10 (the feed limit), stopping early on the same rule.
   - Both return a common `RawReview { source, sourceReviewId, date, rating, text, appVersion? }`. Timeout of 20 s per page. Errors are caught per source and returned as warnings `[RC-8]`.
2. **Cleaning**: `lib/collect/clean.ts`
   - Drop rules with counted reasons: empty, rating outside 1–5, bad date, duplicate ID, duplicate normalized text, non-English (heuristic: share of Latin letters + common-English-word hit rate; Hinglish counts as English if Latin script, recorded as a known limitation).
3. **PII scrub**: `lib/collect/pii.ts`
   - Regexes: email, Indian mobile `(\+91[\s-]?)?[6-9]\d{9}`, PAN `[A-Z]{5}\d{4}[A-Z]`, digit runs of 9 or more, UPI IDs `\b[\w.-]+@[a-z]{3,}\b` → `[REDACTED]`.
   - Store **only** scrubbed text `[CL-2]`.
4. **Store**: `lib/collect/store.ts`
   - Upsert with `ON CONFLICT (source, source_review_id) DO NOTHING`. Return inserted count.
   - `collect(runId)` per source → writes a `CollectionReport` artifact `{ perSource: {fetched, inserted, warnings}, dropped: {reason: n}, windowCoverageWeeks }`.
5. **Seed data**
   - `data/reviews.seed.csv`: an initial backfill, made by running the fetchers locally once (gives 12 weeks of history on day one). `npm run db:seed` imports it, along with `data/sources.seed.json`.
6. **CSV import and export**
   - `app/api/reviews/import/route.ts` (admin): ≤ 5 MB, columns `review_id,date,rating,review_text[,source]`, validated with Zod, same cleaning and PII path, `source = 'csv'`.
   - `app/api/reviews/export/route.ts`: streams CSV for a `runId` or the current window `[RC-7]`.
7. **Reviews page**: table with filters (source, rating, theme once available), pagination, export button, admin-only import.
8. **Cron route (temporary)**: `app/api/cron/weekly/route.ts` checks `Authorization: Bearer ${CRON_SECRET}` and calls `collect()` directly. P5 replaces this with "start workflow".

### Tests
- Unit: every drop rule; PII patterns (positive and negative cases); CSV parsing errors.
- Integration: fetchers against **recorded fixtures** (no live network in CI); idempotent upsert (running twice inserts 0 the second time).
- Route: the cron route rejects a missing or wrong secret.
- Manual: one live fetch locally per store; record counts.

**DoD P2:** production holds ≥ 8 weeks of reviews from both stores; a cron-triggered collect works (trigger it by hand with the secret); CSV round-trip works.

---

## P3. Agent Runtime & Event Log

### Tasks
1. **Schemas**: `lib/schemas.ts`
   - Zod for every contract: `ThemeSet`, `FeeIssue`, `QuoteSet`, `Insights`, `WeeklyPulse`, `FeeExplainer`, `QaVerdict`, `PublishProposal`, `AppendToDocArgs`, `CreateEmailDraftArgs`, `CollectionReport`, plus the `AgentEvent` union (types listed in §7).
   - Export JSON Schema for structured outputs (`z.toJSONSchema` or `zod-to-json-schema`, whichever the installed Zod version supports).
2. **Events**: `lib/events.ts`
   - `emit(runId, agentId, type, payload)`: assigns a monotonic `seq` per run (`SELECT COALESCE(MAX(seq),0)+1` inside a transaction, or a per-run sequence row), truncates large payloads to 8 KB plus a hash, and scrubs any PII again.
   - `readEvents(runId, afterSeq)`.
3. **LLM client**: `lib/llm/client.ts`
   - One `Anthropic` client (server-only), 120 s timeout, `maxRetries: 2`.
   - Pricing table for the configured models → `costUsd(usage)`. Writes `llm_usage` rows.
4. **`runAgent`**: `lib/agents/runAgent.ts`
   - Input: an `AgentDefinition` (§5 shape), input JSON, and `ctx { runId, budget, emit }`.
   - Uses the SDK **tool runner** with the agent's `betaZodTool`s (`strict: true`), `thinking: { type: "adaptive", display: "summarized" }`, `output_config: { effort, format: <agent output JSON schema> }`, streaming, and server-side fallbacks (`betas: ["server-side-fallback-2026-07-01"]`, `fallbacks: "default"`). *Check the exact parameter names against the SDK during P0.*
   - Per-turn hooks emit `agent.thinking` (summaries), `tool.called` and `tool.result`. Checks `stop_reason` (`refusal`, `max_tokens`) before reading content.
   - Enforces `maxIterations` and the run token budget; aborts with `agent.failed` and a clear reason.
   - Validates the final output with Zod; on failure, sends one repair turn with the validation errors, then fails.
   - Returns `{ output, usage, durationMs }` and writes an artifact.
   - Wraps all tool executions: catches errors and returns them as `is_error` tool results instead of crashing the loop.
5. **Tool framework**: `lib/tools/defineTool.ts`
   - A thin wrapper over `betaZodTool` that adds `kind: 'read' | 'propose'`. Code review rule: no tool of another kind may exist (lint rule or unit test that scans the registry).
6. **Fake LLM**: `tests/fakes/fakeClaude.ts`
   - Replays scripted turns (tool calls, final JSON, invalid JSON, refusal) so agents and workflows can be tested without the API.

### Tests
- `runAgent` with the fake: happy path; tool error recovery; invalid output → repair → success; repair failure → `agent.failed`; refusal handling; iteration cap; budget cap; events emitted in order.
- Tool registry test: every tool is `read` or `propose`.

**DoD P3:** a "hello" demo agent with one read tool runs against the real API from a local script and writes events and usage to the DB.

---

## P4. Agents & Validators (M3)

Write each agent as `lib/agents/<id>.ts` + `prompts/<id>.md` (front-matter `version`) + tools in `lib/tools/`. Order below follows data dependencies.

### 4.1 Validators: `lib/validate/` (build first; agents and QA use them)
| File | Checks (PRD §10) |
|---|---|
| `themes.ts` | 1–5 themes; exactly 3 top themes, all present |
| `quotes.ts` | exactly 3; whitespace-normalized verbatim substring of the stored review text; ≤ 40 words; review exists in the run window |
| `fee.ts` | `mention_count ≥ N`; evidence IDs ⊂ matched set; explainer `fee_name` equals the detected fee |
| `pulse.ts` | rendered word count ≤ 250; 4 sections; 3 actions; every number in the text appears in the insights (regex over digits / %) |
| `explainer.ts` | 1–6 bullets; exactly 2 URLs; host matches the allow-list (suffix match on registrable domain); `Last checked:` present |
| `tone.ts` | blocklist from config, case-insensitive whole-word |
| `pii.ts` | reuse the collect PII regexes on all outputs |
| `index.ts` | `runAllChecks(insights, pulse, explainer) → Violation[]` |

Renderers in `lib/render/`: `pulseToMarkdown`, `explainerToMarkdown` (PRD templates), used both for validation (word count) and for display.

### 4.2 Theme Analyst (two steps on Hobby)
- Tools: `get_review_stats` (counts by week, source, rating), `sample_reviews({n, stratify, rating?, week?})`, `search_reviews({query, limit})` (Postgres `ILIKE` / `to_tsvector` full-text), `classify_reviews({themes})`, `get_theme_stats()`.
- **Define step:** the agent samples and searches, then outputs a draft `ThemeSet` (≤ 5 themes with inclusion rules + an "Other" bucket).
- **Classify steps:** code splits the window into batches of 100. Each batch is one LLM call (structured output `[{review_id, theme_id}]`, effort `medium`) and one workflow step. Results go to `run_reviews`.
- **Refine step:** code computes stats (share, average rating, negative share, recency-weighted score). If Other > 15% or overlap is flagged, the agent revises the definitions once and the classify steps re-run for the affected batches only.
- Output: `themes` with code-filled stats, `top_themes` by score.

### 4.3 Fee Investigator (parallel with 4.2)
- Tools: `keyword_scan({families?})` → per fee family: matched count + IDs (code, using the config keyword families); `search_reviews`; `get_reviews({ids})`; `list_known_fees()`.
- Prompt focus: find **misunderstanding** (belief vs. reality); prefer fees covered by the source library; require ≥ N matches.
- Output `FeeIssue`; `mention_count` overwritten by code from `keyword_scan`. If no family has ≥ N matches, the run goes to `NEEDS_ATTENTION`.

### 4.4 Quote Curator
- Tools: `get_reviews_by_theme({theme_id, limit, max_rating?})`, `verify_quote({review_id, text})` → `{ok, reason}` (the same function as the validator).
- The prompt requires every quote to pass `verify_quote` before the final output. Code re-verifies the output.

### 4.5 Pulse Writer (parallel with 4.6)
- Tools: `get_insights()`, `count_words({markdown})`.
- Writes summaries, the observation and actions only. Quotes and stats are injected by the renderer.

### 4.6 Explainer Writer
- Tools: `get_source_library({fee_topic})`; server tools `web_search_20260209` and `web_fetch_20260209` with `allowed_domains` = config allow-list and `max_uses` (search 3, fetch 4).
- Output `FeeExplainer` with `sources: [{id|url, fetched_at}]`; code maps IDs to URLs and sets `last_checked`.
- No grounded source → `NEEDS_ATTENTION`.

### 4.7 QA Critic
- Tools: `run_checks()` (wraps `runAllChecks`), `get_insights()`, `get_review({id})`.
- Output `QaVerdict { status: 'pass' | 'revise', fixes: [{target: 'pulse' | 'explainer', instruction}] }`.
- The code gate is authoritative: even if QA says pass, any validator violation → revise.

### 4.8 Insights assembly (code)
- After 4.2–4.4: build and save the `Insights` artifact (PRD §9.1), all numbers from code.

### Tests
- Unit tests for every tool (DB fixtures) and validator.
- Agent tests with the fake LLM: each agent's happy path and one failure path.
- **Golden-run check** (real API, manual, not in CI): run P4's script on the seed data; check that the outputs pass all validators; save as `tests/fixtures/golden-run.json` for UI work.

**DoD P4:** `npm run pipeline:local -- --until=qa` produces a valid Insights, Pulse and Explainer from production-like data. Cost and duration are recorded.

---

## P5. Orchestration (M3/M4)

### Tasks
1. **`Orchestrator` interface**: `lib/workflow/types.ts`
   - `startRun(trigger)`, `resumeApproval(proposalId, decision)`, `getState(runId)`.
2. **Workflow implementation**: `lib/workflow/run.ts` (if P0 confirmed Vercel Workflow)
   - The `"use workflow"` function `weeklyRun(runId)` with `"use step"` steps: `collectPlay`, `collectApp`, `themeDefine`, `themeClassifyBatch(i)` × n, `themeRefine`, `feeInvestigate`, `quoteCurate`, `assembleInsights`, `writePulse`, `writeExplainer`, `qaReview`, `revise(target)`, `publish`.
   - Parallel: `Promise.all([themeBranch(), feeInvestigate()])` and `Promise.all([writePulse(), writeExplainer()])`.
   - QA loop: up to 2 rounds; re-run only the writer named in the fixes.
   - Approval: create a hook per proposal; `await` both hooks (separately). Each resolution triggers the `executeMcp(proposalId)` step.
   - Each step writes a `run.state` event and updates `runs.state`.
3. **Fallback implementation**: `lib/workflow/stepMachine.ts` (only if needed)
   - `runs.next_step`; `POST /api/internal/step` (token-protected) runs one step, then calls itself with `fetch` (not awaited) for the next. Approval = waiting state; the decision route calls `executeMcp` directly.
4. **Triggers**
   - `app/api/cron/weekly/route.ts` → `orchestrator.startRun('cron')`.
   - `app/api/runs/route.ts` `POST` (admin; rate limit 5/day; rejects if a pre-approval run is active `[RC-2]`).
5. **Failure handling**
   - Step error → retried by Workflow (max 2 for LLM steps; collect steps continue with warnings). Unrecoverable → `FAILED` with an `error` summary; earlier artifacts stay visible.
   - `NEEDS_ATTENTION` path for validation failures after retries, or no fee issue.
6. **Runs page**: history table (started, trigger, state badge, fee issue, reviews, cost).

### Tests
- Workflow tests with the fake LLM: full happy path to `AWAITING_APPROVAL`; QA revision loop; `NEEDS_ATTENTION` (no fee); step failure + retry; concurrent Run now rejected.
- Manual: trigger the cron route on production with the secret; confirm the run reaches `AWAITING_APPROVAL` within budget, with every step < 240 s (check Vercel function logs).

**DoD P5:** Run now and cron both produce a run that reaches `AWAITING_APPROVAL` on production.

---

## P6. Live Workflow View (M4)

### Tasks
1. **Events API**: `app/api/runs/[id]/events/route.ts` `GET ?after=seq` → `{ events, state, done }`; `Cache-Control: no-store`.
2. **Hook**: `useRunEvents(runId)` polls every 1.5 s while the state is active; stops at terminal or `AWAITING_APPROVAL`; backs off on errors.
3. **Components**: `components/workflow/`
   - `WorkflowGraph`: React Flow (`@xyflow/react`), static node layout matching §4.1; node = agent card (name, kind badge: Agent / Tool step / Human gate, status text + color, duration). Animated edge on handoff.
   - `Timeline`: grouped by agent; thinking summaries, tool calls (collapsible input/output JSON with "show more"), outputs, QA revision callouts, warnings.
   - `AgentDetailDrawer`: model, effort, tokens, cost, prompt version, the full event list for that agent.
   - `RunHeader`: state, trigger, start time (shows the actual cron time), total cost, link to approval.
   - `ReplayControls`: play / pause / speed (1×, 4×, 16×), scrubber over `seq`.
4. **Run page**: `app/runs/[id]/page.tsx` with tabs: Workflow · Insights · Pulse · Explainer · MCP Log · Audit.
5. **Dashboard**: latest completed pulse and explainer, current run status card, "Next run: Monday 09:00 IST", Run now (admin).
6. Develop against `tests/fixtures/golden-run.json` events first, then live runs.

### Tests
- Component tests: status mapping, truncation, replay ordering.
- E2E (fake LLM on a preview deploy): start a run → nodes progress → timeline fills → stops at approval.
- Accessibility: axe pass; graph nodes are focusable with text status.

**DoD P6:** a mentor-eye check. A live run on production is understandable without explanation, and replay works for a finished run.

---

## P7. Publisher, Approval & MCP (M5)

### Tasks
1. **MCP server**: `app/api/mcp/route.ts`
   - MCP TS SDK server, Streamable HTTP, stateless. Registers **only** `append_to_doc` and `create_email_draft` with Zod input schemas (`AppendToDocArgs`, `CreateEmailDraftArgs`).
   - Bearer check against `MCP_INTERNAL_TOKEN` before handling the request.
   - `append_to_doc` → insert `doc_entries` (unique `week_of` unless `allow_duplicate`). Returns `{ entry_id, url }`.
   - `create_email_draft` → insert `email_drafts` with `status='draft'`. Returns `{ draft_id, url }`.
2. **MCP client**: `lib/mcp/client.ts`
   - Connect with a Streamable HTTP client transport to `${baseUrl}/api/mcp` with the token header; 30 s timeout.
   - `tools/list` → assert the set is exactly `{append_to_doc, create_email_draft}` (fail closed otherwise).
   - `tools/call` → return the result; log request and response to `mcp_calls` and emit an `mcp.call` event.
3. **Publisher agent**: `lib/agents/publisher.ts`
   - Tools `propose_append_to_doc(args)` and `propose_email_draft(args)` (kind `propose`): validate the args, run `runAllChecks`, compute the SHA-256 of the canonical JSON (sorted keys), and insert a `proposals` row (`pending`). Return `{ proposal_id, status: "queued_for_human_approval" }`.
   - The email body is built by a renderer, not freehand: pulse Markdown + `---` + "Support Snippet: {fee}" block `[MCP-5]`. The agent writes the intro line and checks consistency.
   - Emits `approval.requested`; the run state becomes `AWAITING_APPROVAL`.
4. **Approval page**: `app/runs/[id]/approve/page.tsx`
   - Two panels (Doc, Email). Each shows the rendered preview, the exact MCP tool name + JSON arguments, validation status, and the hash.
   - Buttons: Approve · Edit · Reject. Disabled for visitors, with a "Read-only, admin passcode required" note.
   - Edit: a JSON/Markdown editor → `POST` creates a new proposal version (old one `superseded`), re-validates, and re-renders. Approval binds to the new hash.
   - Duplicate week: if a `doc_entries` row exists for `week_of`, Approve opens a confirm dialog → sets `allow_duplicate`.
5. **Decision route**: `app/api/proposals/[id]/decision/route.ts` (admin, CSRF token)
   - Body `{ decision, payload_sha256 }`. Rejects if the proposal isn't `pending` or the hash doesn't match.
   - Writes an `approvals` row and an `approval.decided` event, then `orchestrator.resumeApproval(...)`.
   - The `executeMcp` step: reload the proposal, **recompute the hash and compare**, call MCP, mark the proposal `executed` / `failed`. No auto-retry for `append_to_doc`; the operator retries from the UI (it checks for an existing entry first). One automatic retry for `create_email_draft`.
6. **Pulse Log page**: entries grouped by week: heading "Week of …", top themes, pulse, fee issue, bullets, sources, a collapsible raw JSON block, and a link to the run.
7. **Drafts page**: list + detail. Each draft has a prominent **"Draft, not sent"** badge, to/subject/body, a "copy support snippet" button, and a link to the MCP call that created it.
8. **Run page MCP Log tab**: the `mcp_calls` table with request/response JSON, duration and status.

### Tests
- MCP server: no token → 401; `tools/list` returns exactly 2; invalid args → error; duplicate week rejected without `allow_duplicate`.
- Decision route: no session → 401; hash mismatch → 409; reject → no MCP call (assert `mcp_calls` is empty); approve doc only → email still pending.
- Static guard: a test fails if any source file contains a send-style tool or route name (`send_email`, `sendMail`, `gmail.send`, etc.).
- E2E: run → approve doc → approve email → the Pulse Log entry and the Draft exist; the MCP log shows 2 `tools/call`.

**DoD P7:** a full production run, end to end. The approval page shows the exact payloads; both approved actions appear in the Pulse Log and Drafts with logged MCP calls; a rejected action produces no MCP call.

---

## P8. Hardening (M6)

- [ ] **Cost guard:** per-run token budget enforced; spend shown on the run and the dashboard; manual run cap of 5/day; alert banner if a run exceeds $2.
- [ ] **Timeouts:** every external call has one (scrapers 20 s, Claude 120 s, MCP 30 s). Step duration logged; any step > 200 s gets split.
- [ ] **Error states:** friendly UI for `FAILED`, `NEEDS_ATTENTION` (with the reason and an "edit by hand" path), scraper warnings, and an empty DB.
- [ ] **Security pass** (§10): CSRF on mutations; security headers (CSP, `X-Frame-Options`, `Referrer-Policy`) in `next.config`; Markdown rendered with sanitization (`rehype-sanitize`); no secrets in client bundles (check the build output); login rate limit verified. Record ASVS requirement IDs and evidence in the README.
- [ ] **Accessibility:** keyboard pass over every page; axe clean; status never shown by color alone.
- [ ] **Performance:** dashboard < 2 s (server components, indexed queries); events polling cheap (indexed `run_id, seq`).
- [ ] **Data hygiene:** confirm no unscrubbed text in `reviews`, `agent_events` or `llm_usage`.
- [ ] **Prompt review:** all prompts versioned; prompt version shown in the agent drawer.
- [ ] **Docs sync:** update `architecture.md` §17 and the PRD with anything that changed.

**DoD P8:** the checklist is complete, CI is green, and two consecutive production runs succeed (one cron-triggered, one manual).

---

## P9. Deliverables & Handoff (M7)

| Deliverable | Action |
|---|---|
| D1 Prototype link | Production URL in the README; optional ≤ 3-min video following PRD §15 |
| D2 Weekly pulse | Download from the latest run → `deliverables/weekly_pulse_<date>.md` |
| D3 Doc snippet | Screenshot of `/pulse-log` → `deliverables/pulse_log.png` |
| D4 Email draft | Screenshot + text export of `/drafts/<id>` → `deliverables/email_draft.{png,md}` |
| D5 Reviews CSV | Export from the run → `deliverables/reviews_sample.csv` |
| D6 Sources | 4–6 URLs listed in the README + on the run page |
| D7 README | How to run locally + deploy; env vars; **where MCP approval happens** (`/runs/[id]/approve` → decision route → `executeMcp`); **the identified fee issue** with evidence counts; architecture link; security notes |

- [ ] Fill in the identified fee issue on `/about`.
- [ ] Make sure a recent completed run exists before sharing (trigger one if the last cron run was more than a few days ago).
- [ ] Share the URL with mentors; keep the admin passcode private.

**DoD P9:** every deliverable is committed or linked; mentors can review the app without help.

---

## Appendix A. Dependencies

| Package | Purpose | Phase |
|---|---|---|
| `next`, `react`, `react-dom`, `typescript` | App | P1 |
| `tailwindcss`, shadcn/ui (+ `@radix-ui/*`, `lucide-react`) | UI | P1 |
| `drizzle-orm`, `drizzle-kit`, `@neondatabase/serverless` | DB | P1 |
| `zod` | Schemas and validation | P1 |
| `google-play-scraper`, `app-store-scraper` | Review fetch | P2 |
| `papaparse` | CSV | P2 |
| `@anthropic-ai/sdk` | Agents | P3 |
| `zod-to-json-schema` (only if the Zod version lacks built-in JSON Schema) | Structured outputs | P3 |
| `workflow` (Vercel Workflow DevKit; confirm the package name in P0) | Orchestration | P5 |
| `@xyflow/react` | Workflow graph | P6 |
| `react-markdown`, `rehype-sanitize` | Safe Markdown | P6 |
| `@modelcontextprotocol/sdk` | MCP server and client | P7 |
| `vitest`, `@playwright/test`, `@axe-core/playwright` | Tests | P1+ |

Check every new dependency's maintenance status and run `npm audit` on it before adding (per `code-quality.md`).

## Appendix B. Environment Variables

| Name | Where | Notes |
|---|---|---|
| `DATABASE_URL` | Vercel (set by Neon integration), `.env.local` | Neon dev branch locally |
| `ANTHROPIC_API_KEY` | Vercel, `.env.local` | Server-only |
| `ADMIN_PASSCODE_HASH` | Vercel, `.env.local` | From `scripts/hash-passcode.ts` |
| `SESSION_SECRET` | Vercel, `.env.local` | 32+ random bytes |
| `CRON_SECRET` | Vercel | Vercel sends it as a bearer token on cron calls |
| `MCP_INTERNAL_TOKEN` | Vercel, `.env.local` | 32+ random bytes; server-only |
| `APP_BASE_URL` | Vercel, `.env.local` | Used by the MCP client to reach `/api/mcp` |

## Appendix C. Risk Checkpoints

| When | Check | If it fails |
|---|---|---|
| End of P0 | Workflow DevKit usable on Hobby | Build `stepMachine.ts` in P5 instead |
| End of P2 | Both scrapers return data from Vercel's servers (not just locally) | Run collection locally on a schedule and upload the CSV; or rely on seed data + CSV import |
| End of P4 | Golden-run cost ≤ $2 and every step ≤ 240 s | Larger classification batches with lower effort, or a cheaper model for classification only (configurable per agent) |
| End of P5 | Cron-triggered run completes on production | Debug with Vercel function logs; fall back to Run now for the demo |
| End of P7 | No MCP call without approval (test + manual) | Blocker: do not share the link until fixed |
