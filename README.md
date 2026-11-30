# Groww Weekly Pulse & Fee Clarifier

Weekly AI agents that turn Groww app reviews into a product pulse and a sourced fee explainer, with human-approved MCP actions. Next.js on Vercel.

**Live app:** https://groww-weekly-pulse-review-rho.vercel.app (public, read-only; actions need the admin passcode)

## What it does

Every Monday at 09:00 IST (or when an admin clicks **Run now**), a team of AI agents:

1. **Collects** new Groww reviews from the Play Store and the App Store, removes personal details, and stores them.
2. **Finds themes**: the Theme Analyst defines up to 5 themes; every sampled review is sorted into one; code computes the counts and ranks the top 3.
3. **Finds the fee users misunderstand most**: the Fee Investigator reads fee-related complaints (counts from code, at least 5 mentions required).
4. **Picks 3 real quotes**: the Quote Curator must pass a word-for-word check in code for every quote.
5. **Writes** a ≤250-word weekly pulse and a ≤6-bullet fee explainer with 2 official sources.
6. **Checks**: the QA Critic and the code validators send fixes back to the writers (up to 2 rounds).
7. **Proposes** two MCP actions (a Pulse Log entry and an email draft) and **waits for an admin to approve each one**.
8. After approval, the app's **MCP client calls the app's MCP server**, which appends to the Pulse Log and saves an email draft. **No email is ever sent.**

Mentors can watch the agents work on each run's page. **Run now** starts a real run only for an admin (passcode); without the passcode it plays the latest stored run, so visitors never spend LLM tokens.

## Where approval happens

- Each run pauses at **Awaiting approval** (the durable workflow suspends on one hook per action).
- **`/runs/<id>/approve`** shows, for each action: a preview, a plain confirmation sentence, the exact MCP tool name and arguments, and the payload's SHA-256 fingerprint.
- **Approve / Edit / Reject** need the admin passcode. Edits create a new version that is re-checked and must be approved again.
- `POST /api/proposals/<id>/decision` checks the admin session and the fingerprint, records the decision, and resumes the workflow.
- The workflow's `execute` step re-computes the fingerprint and refuses to call MCP if the payload changed after approval.

## How MCP is used

| Piece | Where |
|---|---|
| MCP server with exactly two tools, `append_to_doc` and `create_email_draft` (bearer-protected) | `app/api/mcp/route.ts` |
| MCP client: `tools/list` (fails closed on unexpected tools) then `tools/call`; every request/response logged | `lib/mcp/client.ts` |
| The only caller of the client: the approved-proposal executor | `lib/pipeline/execute.ts` |
| Results | **Pulse Log** (`/pulse-log`) and **Email Drafts** (`/drafts`, labeled "Draft, not sent") |

Agents never hold MCP tools. The Publisher agent can only *queue* proposals; a static test (`tests/unit/safety-guards.test.ts`) fails the build if any send-style code appears or if MCP is called from anywhere else.

## Identified fee issue

Filled in from the first completed run (the About page always shows the latest one). Candidate with verified official sources: **DP charges** on selling shares.

## Sources

Official pages in the source library (`data/sources.seed.json`, verified 2026-11-30):

1. https://groww.in/pricing
2. https://groww.in/help/stocks,-f&o,-ipo-&-mtf/searchable/when-are-dp-charges-levied
3. https://groww.in/help/stocks,-f&o,-ipo-&-mtf/searchable/are-dp-charges-per-stock-or-per-order
4. https://groww.in/help/stocks,-f&o,-ipo-&-mtf/discoverable/what-are-the-different-charges-mentioned-in-the-report
5. https://groww.in/help/payments-&-withdrawals/payments-charges/apart-from-brokerage--what-fees-am-i-charged--93

The Explainer Writer may also fetch pages from the official-domain allow-list (`groww.in`, `sebi.gov.in`, `amfiindia.com`, `nseindia.com`, `bseindia.com`, `cdslindia.com`, `nsdl.co.in`) during a run.

## Tech

Next.js 16 (App Router) · TypeScript · Tailwind + shadcn/ui · Neon Postgres + Drizzle · Vercel Workflow (durable steps + approval hooks) · Vercel AI SDK with **Groq** (`openai/gpt-oss-120b` for agents, `openai/gpt-oss-20b` for classification; free tier) and optional **Claude** per agent · MCP TypeScript SDK v2.

Design docs: [PRD](docs/PRD.md) · [Architecture](docs/architecture.md) · [Implementation plan](docs/implementation.md) · [Code quality](docs/code-quality.md)

## Running locally

Requirements: Node 22+, a Neon (or any Postgres) database, a Groq API key.

```bash
npm install
cp .env.example .env.local            # fill in the values (see below)
npm run hash-passcode -- 'your-passcode'   # paste the output as ADMIN_PASSCODE_HASH
npm run db:migrate                    # create tables
npm run db:seed                       # load the initial reviews and the source library
npm run dev                           # http://localhost:3000
```

Useful scripts:

| Script | What it does |
|---|---|
| `npm run pipeline:local` | Runs the whole analysis pipeline once against your database and prints the agent events |
| `npm run backfill` | Re-fetches ~12 weeks of reviews into `data/reviews.seed.csv` (developer only) |
| `npm test` | Unit tests (plus DB integration tests when `TEST_DATABASE_URL` is set) |
| `npm run lint` / `npm run typecheck` | Lint and type checks |

### Environment variables

| Name | Purpose |
|---|---|
| `DATABASE_URL` | Postgres connection string (set automatically by the Vercel Neon integration) |
| `GROQ_API_KEY` | Groq API key (agents and classification) |
| `ANTHROPIC_API_KEY` | Optional: only if an agent in `config/app.ts` is switched to Claude |
| `ADMIN_PASSCODE_HASH` | Output of `npm run hash-passcode` |
| `SESSION_SECRET`, `CRON_SECRET`, `MCP_INTERNAL_TOKEN` | Random strings, 32+ characters |
| `APP_BASE_URL` | Public URL of the app (the MCP client calls `<APP_BASE_URL>/api/mcp`) |

## Deploying

Push to `main`; Vercel builds and deploys. `vercel.json` schedules the weekly run (`30 3 * * 1` UTC = Monday 09:00 IST; on the Hobby plan it fires within that hour). Apply migrations to production with `DATABASE_URL=<production direct URL> npm run db:migrate`.

## Security notes

- Public pages are read-only. Run now, approve, edit and reject require an admin session (scrypt-hashed passcode, HMAC-signed HttpOnly SameSite=Strict cookie, login rate limit) and a same-origin request.
- The cron route requires `CRON_SECRET`; the MCP server requires `MCP_INTERNAL_TOKEN`.
- Review text is PII-scrubbed before storage and again before any event is stored; reviewer names are never kept.
- Agents treat review text as data; they have no side-effect tools; MCP runs only from approved, fingerprint-bound payloads.
- Production responses carry CSP, `X-Frame-Options: DENY`, `nosniff`, a strict referrer policy and a restrictive permissions policy.
- Free LLM quota is protected by a 2-per-day cap on manual runs and a per-run token budget.

## Deliverables

| # | Deliverable | Where |
|---|---|---|
| D1 | Working prototype | Live app link above |
| D2 | Weekly product pulse | Dashboard and each run's Pulse tab; copy in `deliverables/` after the first run |
| D3 | Notes/Doc snippet | `/pulse-log` |
| D4 | Email draft | `/drafts` |
| D5 | Reviews CSV | `/reviews` downloads; `data/reviews.seed.csv` |
| D6 | Source list | Above |
| D7 | This README | — |
