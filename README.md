# Groww Weekly Pulse & Fee Clarifier

Weekly AI agents that turn Groww app reviews into a product pulse and a sourced fee explainer, with human-approved MCP actions. Next.js on Vercel.

**Live app:** https://groww-weekly-pulse-review-rho.vercel.app (public, read-only; actions need the admin passcode)

## What it does

Each week, when an admin clicks **Analyze reviews**, a team of AI agents:

1. **Collects** new Groww reviews from the Play Store and the App Store, removes personal details, and stores them.
2. **Finds themes**: the Theme Analyst defines up to 5 themes; every sampled review is sorted into one; code computes the counts and ranks the top 3.
3. **Finds the fee users misunderstand most**: the Fee Investigator reads fee-related complaints (counts from code, at least 5 mentions required).
4. **Picks 3 real quotes**: the Quote Curator must pass a word-for-word check in code for every quote.
5. **Writes** a ≤250-word weekly pulse and a ≤6-bullet fee explainer with 2 official sources.
6. **Checks**: the QA Critic and the code validators send fixes back to the writers (up to 2 rounds).
7. **Proposes** two MCP actions (a Pulse Log entry and an email draft) and **waits for an admin to approve each one**.
8. After approval, the app's **MCP client calls the app's MCP server**, which appends to the Pulse Log and saves an email draft. If Google is connected, the same tools also append to a **real Google Doc** and save a **real Gmail draft**. **No email is ever sent.**

Anyone can watch the agents work on each run's page. **Analyze reviews** starts a real run only for an admin (passcode); without the passcode it plays the latest stored run, so visitors never spend LLM tokens.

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
| Optional Google mirror: Docs `batchUpdate` and Gmail `drafts.create` only | `lib/google/client.ts` |
| Results | **Pulse Log** (`/pulse-log`) and **Email Drafts** (`/drafts`), with Google Docs / Gmail links when connected |

Agents never hold MCP tools. The Publisher agent can only *queue* proposals; a static test (`tests/unit/safety-guards.test.ts`) fails the build if any send-style code appears or if MCP is called from anywhere else.

## Identified fee issue

**Brokerage: the per-order charge vs. the total charged per trade** (90 fee mentions in the 12-week window; production run of 1 Dec 2026). Users think Groww's brokerage alone is ₹50–₹200+ per trade. Brokerage is a capped per-order fee (₹20 or 0.1%, minimum ₹5, for equity); the bigger totals add statutory charges (STT, exchange charges, GST, stamp duty) and MTF costs. The About page always shows the latest run's fee issue.

## Sources

Cited in this week's explainer:

1. https://groww.in/pricing/stocks
2. https://groww.in/pricing/futures-and-options

Also in the curated source library (`data/sources.seed.json`, verified 2026-11-30):

3. https://groww.in/help/payments-&-withdrawals/payments-charges/apart-from-brokerage--what-fees-am-i-charged--93
4. https://groww.in/help/stocks,-f&o,-ipo-&-mtf/discoverable/what-are-the-different-charges-mentioned-in-the-report
5. https://groww.in/help/stocks,-f&o,-ipo-&-mtf/searchable/when-are-dp-charges-levied
6. https://groww.in/help/stocks,-f&o,-ipo-&-mtf/searchable/are-dp-charges-per-stock-or-per-order

The Explainer Writer may also fetch pages from the official-domain allow-list (`groww.in`, `sebi.gov.in`, `amfiindia.com`, `nseindia.com`, `bseindia.com`, `cdslindia.com`, `nsdl.co.in`) during a run.

## Tech

Next.js 16 (App Router) · TypeScript · Tailwind + shadcn/ui · Neon Postgres + Drizzle · Vercel Workflow (durable steps + approval hooks) · Vercel AI SDK with **Claude Opus 5.5** (`claude-opus-5-5`, adaptive thinking; Groq selectable per agent) · MCP TypeScript SDK v2. A full run takes about 10 minutes and costs about $3–3.50 (every review with real content is classified; one-word and generic-praise reviews are counted but not analyzed).

Design docs: [PRD](docs/PRD.md) · [Architecture](docs/architecture.md) · [Implementation plan](docs/implementation.md) · [Code quality](docs/code-quality.md)

## Running locally

Requirements: Node 22+, a Neon (or any Postgres) database, an Anthropic API key (use a separate workspace with a spend limit).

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
| `ANTHROPIC_API_KEY` | Claude API key (all agents and classification) |
| `GROQ_API_KEY` | Optional: only if an agent in `config/app.ts` is switched to Groq |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`, `GOOGLE_DOC_ID` | Optional: all four enable the Google Doc + Gmail draft mirror (see below) |
| `ADMIN_PASSCODE_HASH` | Output of `npm run hash-passcode` |
| `SESSION_SECRET`, `CRON_SECRET`, `MCP_INTERNAL_TOKEN` | Random strings, 32+ characters |
| `APP_BASE_URL` | Public URL of the app (the MCP client calls `<APP_BASE_URL>/api/mcp`) |

## Google Doc + Gmail drafts (optional)

Without this, approved actions go to the in-app Pulse Log and Drafts only. With it, they also go to a real Google Doc and your Gmail drafts (never sent).

1. In Google Cloud Console, create a project and enable the **Google Docs API** and the **Gmail API**.
2. Configure the OAuth consent screen (External) and add your Google account as a test user. In Testing mode, refresh tokens expire after 7 days; publish the app to avoid that.
3. Create an OAuth client of type **Desktop app**. Put its ID and secret in `.env` as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
4. Create a Google Doc and put its URL in `.env` as `GOOGLE_DOC_ID`.
5. Run `npm run google:auth`, open the link, and allow access. The refresh token is written to `.env` (it isn't printed).
6. For production, add the same four variables in Vercel.

Everything done in Google Cloud, and how to revoke it after the demo: [docs/google-setup.md](docs/google-setup.md).

## Deploying

Push to `main`; Vercel builds and deploys. No cron is scheduled: an admin starts each run. To bring back an automatic weekly run, add `"crons": [{ "path": "/api/cron/weekly", "schedule": "30 3 * * 1" }]` to `vercel.json` (Monday 09:00 IST). Apply migrations to production with `DATABASE_URL=<production direct URL> npm run db:migrate`, and load the source library with `DATABASE_URL=<production direct URL> npm run db:seed`.

## Security notes

- Public pages are read-only. Analyze reviews, approve, edit and reject require an admin session (scrypt-hashed passcode, HMAC-signed HttpOnly SameSite=Strict cookie, login rate limit) and a same-origin request.
- The cron route requires `CRON_SECRET`; the MCP server requires `MCP_INTERNAL_TOKEN`.
- Review text is PII-scrubbed before storage and again before any event is stored; reviewer names are never kept.
- Agents treat review text as data; they have no side-effect tools; MCP runs only from approved, fingerprint-bound payloads.
- Production responses carry CSP, `X-Frame-Options: DENY`, `nosniff`, a strict referrer policy and a restrictive permissions policy.
- LLM spend is protected: only admins can start runs (max 2 manual runs a day, each confirmed with its expected cost), visitors' **Analyze reviews** plays back the latest run, and each run has a token budget.

## Deliverables

Everything from the production run of 1 Dec 2026 is in [`deliverables/`](deliverables/README.md).

| # | Deliverable | Where |
|---|---|---|
| D1 | Working prototype | https://groww-weekly-pulse-review-rho.vercel.app (click **Analyze reviews**) · [demo video (2:41)](deliverables/demo.mp4) |
| D2 | Weekly product pulse | [`deliverables/weekly_pulse_2026-12-01.md`](deliverables/weekly_pulse_2026-12-01.md), fee explainer [`deliverables/fee_explainer_2026-12-01.md`](deliverables/fee_explainer_2026-12-01.md) |
| D3 | Notes/Doc snippet | [`deliverables/pulse_log_entry.md`](deliverables/pulse_log_entry.md), [screenshot](deliverables/screenshots/04_pulse_log_entry.png), live [/pulse-log](https://groww-weekly-pulse-review-rho.vercel.app/pulse-log) |
| D4 | Email draft | [`deliverables/email_draft.md`](deliverables/email_draft.md), [screenshot](deliverables/screenshots/05_email_draft.png), live [/drafts](https://groww-weekly-pulse-review-rho.vercel.app/drafts) |
| D5 | Reviews CSV | [`deliverables/reviews_analyzed.csv`](deliverables/reviews_analyzed.csv) (all 2,908 analyzed reviews, each with its theme); full datasets at [/reviews](https://groww-weekly-pulse-review-rho.vercel.app/reviews) and `data/reviews.seed.csv` |
| D6 | Source list | [Sources](#sources) above and [`deliverables/sources.md`](deliverables/sources.md) |
| D7 | This README | — |

---

Built by [Ritwij](https://www.linkedin.com/in/ritwijn/).
