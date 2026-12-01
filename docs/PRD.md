# PRD: Groww Weekly Pulse & Fee Clarifier

| Field | Value |
|---|---|
| Product | Groww (investing & trading app) |
| Project | Agentic AI workflow, deployed as a live web app: Review Collection → Review Intelligence → Weekly Product Pulse → Fee Explainer → approval-gated MCP actions |
| Status | v4 (live app + weekly schedule + visible agentic workflow; Claude Opus 5.5; optional Google Doc + Gmail targets) |
| Last updated | 2026-11-29 |
| Source | [`docs/problemstatement.txt`](problemstatement.txt) |
| Architecture | [`docs/architecture.md`](architecture.md) |

---

## 1. Background

Groww users leave thousands of public reviews on the Play Store and App Store. These reviews hold useful signal: bugs, UX friction, feature requests and, very often, confusion about fees and charges (brokerage, DP charges, exit load, AMC, etc.). Today, turning this raw feedback into something actionable is manual and inconsistent:

- **Product teams** lack a dependable weekly read on user sentiment and the issues that are trending.
- **Support teams** keep answering the same fee questions one ticket at a time, with no standard, sourced explanation to reuse.

This project builds a **live, scheduled, agentic AI workflow**. Every week, a team of AI agents collects fresh reviews and turns them into:
1. A structured **internal weekly product pulse**.
2. A **standardized, sourced fee explanation**, tied directly to what users are confused about.

A human approves the result in the web app. Only then are both outputs **logged to a doc and drafted as an email via MCP tool calls**. **No email is ever sent.**

The app is deployed on **Vercel** and shared as a **public link anyone can open**. Visitors can watch the agents work, step by step.

## 2. Problem Statement

> Build an AI workflow that transforms raw customer feedback into a structured internal update and a ready-to-use customer communication, and uses MCP (with approval gating) to log and share the output across internal tools.

The workflow simulates a real Product + Support loop:
- Product tracks user sentiment week over week.
- Support proactively writes clear explanations for recurring confusion.

### 2.1 How this project reads the brief

| Brief says | This project does |
|---|---|
| "1 public reviews CSV (last 8–12 weeks)" | Reviews are **fetched automatically every week** and stored. Each run analyzes the rolling last 8–12 weeks, and the reviews are **downloadable as CSV**: the initial seed dataset, all scraped reviews, and the exact set each run analyzed. **Nobody can upload a CSV** through the app. |
| "Show a user approval step before taking any action" | A **web approval page** with Approve / Edit / Reject for each action, protected by an admin passcode. |
| "Append to Notes/Doc" | An MCP tool call `append_to_doc` to the app's own **MCP server**, which appends to an in-app **Pulse Log** and, when Google is connected, to a real Google Doc. |
| "Create Email Draft (No auto-send)" | An MCP tool call `create_email_draft`, which saves a draft to an in-app **Email Drafts** page, clearly marked "Draft, not sent". There is **no send capability anywhere** in the system. |
| "A simple simulated approval step" is acceptable | The approval is real (a person clicks a button). The action targets are simulated, but the **MCP calls are real** (a real MCP client talking to a real MCP server over HTTP). |

## 3. Goals & Non-Goals

### 3.1 Goals
| # | Goal |
|---|---|
| G1 | Pull the main themes (max 5) out of the last 8–12 weeks of public reviews and rank the top 3. |
| G2 | Surface 3 **real, verbatim** user quotes that support the themes. |
| G3 | Find **one** recurring fee or charge confusion, backed by evidence from the reviews. |
| G4 | Produce a weekly pulse of **≤250 words** with a fixed structure. |
| G5 | Produce a fee explainer of **≤6 bullets** in a neutral, facts-only tone, with **2 official source links** and a "Last checked" date. |
| G6 | Require **explicit human approval** in the web app before any MCP action. |
| G7 | After approval, call MCP tools to **append** a structured entry to the Pulse Log and **create** an email draft. Never send. |
| G8 | **Run automatically every week** on a schedule, with a manual "Run now" for demos. |
| G9 | **Make the agentic workflow visible**: a live view of each agent's status, reasoning summary, tool calls and handoffs, during a run and replayable afterwards. |
| G10 | Be **publicly viewable** through a shared Vercel URL, with no login needed to view. Admin actions are protected. |

### 3.2 Non-Goals
- Sending any email, or posting anything outside the app.
- Sending email. Drafts are created (in-app, and in Gmail when connected); nothing is sent.
- Personalized replies to individual reviewers.
- Financial or investment advice of any kind.
- Multi-product or multi-language support (v1 is English only).
- User accounts or roles beyond a single admin passcode.
- Real-time review streaming (weekly batch only).

## 4. Users & Personas

| Persona | Need | What they get |
|---|---|---|
| **Priya, Product Manager** | A quick weekly read on what users are struggling with | Weekly Product Pulse (themes, quotes, observation, 3 action ideas) |
| **Arjun, Support Lead** | A consistent, accurate answer to a fee question that keeps coming up | Fee Explainer snippet ready to paste into tickets or macros |
| **Operator / Admin** (the project owner) | Confidence that nothing goes out without being checked | Approval page with exact MCP payloads; Run now; passcode-protected |
| **Visitor** (anyone with the link) | To understand and evaluate how the system works, quickly | A public dashboard: latest pulse, the live agent workflow view, MCP tool-call log, Pulse Log, email drafts, run history |

## 5. User Stories

1. As a **PM**, I want reviews grouped into a small number of themes so I can see the big picture without reading hundreds of reviews.
2. As a **PM**, I want real user quotes next to each theme so the insights feel credible.
3. As a **PM**, I want 3 concrete action ideas so the pulse leads to decisions.
4. As a **Support Lead**, I want the most misunderstood fee identified automatically from reviews so I address real confusion.
5. As a **Support Lead**, I want a short, neutral, sourced explanation I can reuse in replies.
6. As an **Operator**, I want the workflow to run by itself every week so I don't have to remember.
7. As an **Operator**, I want to approve, edit or reject each action before it happens.
8. As an **Operator**, I want a "Run now" button so I can demo a full run on demand.
9. As a **Visitor**, I want to watch the agents work (who is doing what, which tools they call, how they hand off) so I can judge the agentic design.
10. As a **Visitor**, I want to see the exact MCP requests and responses so I can verify that MCP is really used and gated.
11. As a **Visitor**, I want to browse past runs so I can review results even when no run is in progress.

## 6. System Overview

```
             ┌──────────── Vercel Cron (weekly) / "Run now" (admin) ────────────┐
             ▼                                                                   │
  ┌─────────────────────┐                                                        │
  │ Collector           │  fetch Play Store + App Store reviews → DB (dedupe)    │
  └──────────┬──────────┘                                                        │
             ▼                                                                   │
  ┌─────────────────────┐   ┌─────────────────────┐                              │
  │ Theme Analyst agent │   │ Fee Investigator    │   (run in parallel)          │
  │ ≤5 themes, top 3    │   │ agent: 1 fee issue  │                              │
  └──────────┬──────────┘   └──────────┬──────────┘                              │
             ▼                         │                                         │
  ┌─────────────────────┐              │                                         │
  │ Quote Curator agent │              │                                         │
  │ 3 verbatim quotes   │              │                                         │
  └──────────┬──────────┘              │                                         │
             ▼                         ▼                                         │
  ┌─────────────────────┐   ┌─────────────────────┐                              │
  │ Pulse Writer agent  │   │ Explainer Writer    │   (run in parallel)          │
  │ ≤250 words          │   │ agent: ≤6 bullets   │                              │
  └──────────┬──────────┘   └──────────┬──────────┘                              │
             └────────────┬────────────┘                                         │
                          ▼                                                      │
               ┌─────────────────────┐   revise (≤2 loops)                       │
               │ QA Critic agent     │──────────▶ writers                        │
               └──────────┬──────────┘                                           │
                          ▼                                                      │
               ┌─────────────────────┐                                           │
               │ Publisher agent     │  proposes MCP tool calls (queued)         │
               └──────────┬──────────┘                                           │
                          ▼                                                      │
               ┌─────────────────────┐                                           │
               │ HUMAN APPROVAL      │  web page · Approve / Edit / Reject       │
               └──────────┬──────────┘                                           │
                          ▼ approved only                                        │
           ┌──────────────┴───────────────┐                                      │
           ▼                              ▼                                      │
  MCP: append_to_doc             MCP: create_email_draft                         │
  → Pulse Log page               → Email Drafts page (never sent)                │
                                                                                 │
  Every step streams events to the ── Live Agent Workflow view ──────────────────┘
```

## 7. Functional Requirements

### 7.1 Review Collection (scheduled)
| ID | Requirement |
|---|---|
| RC-1 | A scheduled job runs **weekly on Monday at 09:00 IST** (configurable) and starts a full run. On the Vercel Hobby plan the trigger may land anywhere within the 09:00–09:59 hour; the UI shows the actual start time. |
| RC-2 | The admin can start a run on demand ("Run now"). Only one run may be active at a time. |
| RC-3 | Fetch recent public Groww reviews from **both the Google Play Store and the Apple App Store**. Each source can be turned off in config, and a failure in one source doesn't block the other. |
| RC-4 | Store reviews in the database, **deduplicated** by `(source, source_review_id)`. Fetching is incremental: only reviews newer than the last stored one are added. |
| RC-5 | Each run analyzes the rolling window of **the last 8–12 weeks** (default 12) of stored reviews. If coverage is < 8 weeks, warn and continue. |
| RC-6 | The database is seeded once, by the developer from the command line, with an **initial dataset** (a PII-scrubbed backfill of ~12 weeks from both stores). **There is no CSV upload in the app**, for admins or anyone else. |
| RC-7 | Anyone can **view and download as CSV**: (a) the initial seed dataset, (b) all scraped reviews, (c) the reviews in the current analysis window, and (d) the exact reviews a given run analyzed, with their theme assignments (deliverable D5). |
| RC-8 | If fetching fails (store change, rate limit), the run continues with the reviews already stored and records a warning. |

### 7.2 Review Cleaning
| ID | Requirement |
|---|---|
| CL-1 | Drop rows with empty text, duplicates, ratings outside 1–5, and non-English text; record counts per reason. |
| CL-2 | Strip PII (emails, phone numbers, PAN- or account-like strings) **before** text is stored for analysis or sent to the LLM. |

### 7.3 Review Intelligence
| ID | Requirement |
|---|---|
| RI-1 | Group reviews into **at most 5 themes**. Each theme has a label, a one-line description, a review count, a share of total (%), average rating, and negative share. |
| RI-2 | Rank themes and select the **top 3** (volume weighted by negative sentiment and recency). |
| RI-3 | Extract **exactly 3 verbatim user quotes** (each ≤ 40 words) mapped to the top themes. Each quote must match its source review text exactly (checked in code) and keep its review ID. |
| RI-4 | Detect **1 recurring fee or charge confusion**: mentioned in at least N reviews (default 5) and about a specific, named fee. |
| RI-5 | Fee issue output: `fee_name`, `confusion_summary` (what users believe vs. what actually happens), `mention_count`, 2–3 evidence review IDs. |
| RI-6 | All counts and percentages are **computed in code**, never by the LLM. |
| RI-7 | **Low-value reviews are counted but not analyzed.** A review is analyzed only if it has at least 4 real words (emoji and punctuation don't count), at least 3 different words, and at least one specific word (not only generic praise or filler such as "best app for trading"). The rest (about 73% of Groww reviews, average 4.8★) keep counting toward totals and ratings but are left out of theme clustering, theme shares and quote selection. Every run shows how many reviews were **analyzed** and how many were **excluded**, by reason (too short, generic praise), with their average rating. Every analyzable review is classified (about 3,400 per 12-week window), so theme shares are exact; a stratified sample is used only above a 6,000 safety cap. |

### 7.4 Weekly Product Pulse (internal)
| ID | Requirement |
|---|---|
| WP-1 | **≤ 250 words**, enforced by a check in code. |
| WP-2 | Fixed sections in order: **Top Themes** (3), **What Users Are Saying** (the 3 quotes), **Key Observation**, **Action Ideas** (exactly 3). |
| WP-3 | Header: `Groww Weekly Product Pulse, Week of <YYYY-MM-DD>`. |
| WP-4 | Only facts from the run's insights; no invented numbers. |
| WP-5 | Viewable in the app; downloadable as Markdown (deliverable D2). |

**Template:**
```markdown
# Groww Weekly Product Pulse, Week of {date}

**Top Themes**
1. {theme_1}: {summary} ({share}%)
2. {theme_2}: {summary} ({share}%)
3. {theme_3}: {summary} ({share}%)

**What Users Are Saying**
- "{quote_1}"
- "{quote_2}"
- "{quote_3}"

**Key Observation**
{observation}

**Action Ideas**
1. {action_1}
2. {action_2}
3. {action_3}
```

### 7.5 Fee Explainer (support snippet)
| ID | Requirement |
|---|---|
| FE-1 | Explains **the fee identified in RI-4**, not a generic one. The header names the fee and the confusion it addresses. |
| FE-2 | **≤ 6 bullets**: what it is, when it applies, how much or how it is calculated, why it's charged, where to see it, how to reduce it (if applicable). |
| FE-3 | **Neutral, facts-only tone.** No marketing, opinions, apologies, or investment advice. |
| FE-4 | **Exactly 2 official source links**, from an allow-listed set of domains (Groww, SEBI, AMFI, NSE, BSE, CDSL, NSDL, AMC sites). |
| FE-5 | Ends with `Last checked: <YYYY-MM-DD>`, the date the sources were fetched. |
| FE-6 | Every fact comes from a cited source page, fetched during the run or taken from a curated source library. |

**Template:**
```markdown
### Understanding {fee_name}
_Addresses: {confusion_summary}_

- {bullet_1}
- ...(≤6)

**Sources:**
1. {source_link_1}
2. {source_link_2}

Last checked: {date}
```

### 7.6 Agentic Workflow & Visualization
| ID | Requirement |
|---|---|
| AG-1 | The workflow is carried out by **named, specialized AI agents** (§6). Each agent has a defined role, its own tools, and a structured output. Agents choose which tools to call and in what order. |
| AG-2 | Agents hand off through structured outputs. The orchestrator runs independent agents **in parallel** (Theme Analyst ∥ Fee Investigator; Pulse Writer ∥ Explainer Writer). |
| AG-3 | A **QA Critic** agent reviews both drafts against the rules (§10) and can send them back to the writers with specific fixes (max 2 revision loops). |
| AG-4 | Every agent step emits events (started, reasoning summary, tool call + result, output, handoff, finished or failed), which are stored per run. |
| AG-5 | A **Live Workflow view** shows the agent graph with per-agent status (idle / running / waiting / done / failed), a timeline of events, and expandable tool calls with inputs and outputs. It updates during a run (≤ 2 s delay). |
| AG-6 | Finished runs can be **played back** in the same view at real pace (compressed to about a minute), with play/pause, a scrubber and 1×/2×/4× speed. |
| AG-7 | **Run now** is shown to everyone. For an admin it starts a real run (after a confirmation showing the last run's cost). Without the admin passcode it plays back the latest stored run, so visitors never trigger LLM calls or spend tokens. Nothing new is recorded by a playback. |
| AG-7 | Each agent card shows the model, tokens used, duration and cost estimate. |
| AG-8 | Deterministic steps (fetching, counting, validation) are labeled as **tool steps**, visually distinct from **agent** steps, so the view is honest about what the LLM decides. |

### 7.7 Approval Gate
| ID | Requirement |
|---|---|
| AP-1 | **No MCP action runs without explicit approval in the web app.** |
| AP-2 | The approval page shows the weekly pulse, the fee explainer, and the **exact MCP tool-call payloads** (`append_to_doc` arguments; `create_email_draft` arguments). |
| AP-3 | Options for each action: **Approve**, **Edit** (edit, re-validate, re-preview), **Reject** (no action; logged). |
| AP-4 | Doc and email are approved **separately**. |
| AP-5 | Approve, Edit, Reject and Run now require the **admin passcode**. Visitors without it see a read-only view with the buttons disabled and a note explaining why. |
| AP-6 | Each decision is logged with timestamp, decision and payload hash, and shown in the run's audit trail. |
| AP-7 | A run waiting for approval stays waiting indefinitely; no timeout auto-approves anything. |
| AP-8 | Each action's Approve button sits under a **plain confirmation sentence** saying exactly what will happen, filled in with the real values. Doc: "Approve appending the Week of {date} entry to the Pulse Log." Email: "Approve creating an email draft to {recipients} with the subject '{subject}'. It will not be sent." The sentence updates after an edit. |

### 7.8 MCP Actions (post-approval)
| ID | Requirement |
|---|---|
| MCP-1 | The app hosts an **MCP server** (Streamable HTTP) exposing exactly two tools: `append_to_doc` and `create_email_draft`. There is no send tool. |
| MCP-2 | After approval, the app's **MCP client** calls the approved tool with the approved payload. |
| MCP-3 | `append_to_doc` appends (never overwrites) an entry with: `date`, `top_themes`, `weekly_pulse`, `identified_fee_issue`, `explanation_bullets`, `source_links`. It is shown on the **Pulse Log** page (deliverable D3). |
| MCP-4 | Idempotent: appending a second entry for the same week asks for confirmation. |
| MCP-5 | `create_email_draft` saves a draft with subject `Weekly Product Pulse + Customer Clarification — Week of <YYYY-MM-DD>` and a body containing (1) the weekly pulse and (2) the fee explanation as a clearly marked **reusable support snippet**. Shown on the **Email Drafts** page, labeled "Draft, not sent" (deliverable D4). |
| MCP-6 | Recipients are placeholder team aliases (`product-team@example.com`, `support-team@example.com`), configurable. |
| MCP-7 | Every MCP request and response is logged and shown in an **MCP Tool-Call Log** on the run page. |
| MCP-8 | The MCP server only accepts requests carrying the app's internal token. |
| MCP-9 | When Google is connected (optional `GOOGLE_*` settings), `append_to_doc` also appends the entry to a real **Google Doc** and `create_email_draft` also saves a real **Gmail draft**. The in-app write happens first; a Google failure is reported in the tool result and never undoes it. Only the Docs `batchUpdate` and Gmail `drafts.create` endpoints are used. |
| MCP-10 | Every proposal is checked against the MCP tool's input schema when it is created or edited. A payload the server would reject shows as a failing check and cannot be approved. |

### 7.9 Web App Pages
| Page | Content | Access |
|---|---|---|
| `/` Dashboard | **Data summary line** (UX-1); a "This week" card with four plain steps (collect, find themes, write, approve & save) and one main action (Run now, or Review & approve while waiting); latest pulse and explainer | Public (real runs: admin) |
| `/runs` | Run history: date, status, fee issue, review count | Public |
| `/runs/[id]` | **Live Workflow view** (graph + timeline), insights, outputs, MCP Tool-Call Log, audit trail | Public |
| `/runs/[id]/approve` | Approval page (§7.7) | Public view; actions admin only |
| `/pulse-log` | The appended doc entries, with an "Open in Google Docs" link when Google is connected | Public |
| `/drafts` | Email drafts, with an "Open in Gmail" link when Google is connected | Public |
| `/reviews` | Browse stored reviews, filter by source, rating, theme or dataset (seed vs. scraped); CSV downloads (RC-7) | Public |
| `/run` | Run now for visitors: plays back the latest stored run | Public |
| `/about` | How it works: architecture diagram, agents, where approval happens, the identified fee issue, sources | Public |

### 7.10 UX Copy & Status

| ID | Requirement |
|---|---|
| UX-1 | The dashboard shows a **data summary line** before and between runs, e.g. "3,244 reviews stored · Play Store 2,610 · App Store 634 · analysis window 30 Aug – 22 Nov 2026 (12 weeks) · last collected Mon 23 Nov, 09:14 IST". Counts come from the database. |
| UX-2 | Run status is always shown as a **plain-language line**, never a raw state name. For example: "Collecting reviews from both stores…", "Agents are analyzing 1,500 reviews…", "Waiting for approval.", "Doc entry approved and logged. Email draft still waiting for approval.", "Completed. Doc entry logged; email draft created.", "Needs attention: no fee issue had enough evidence this week." The raw state stays available in a tooltip for reviewers. |
| UX-3 | Empty states explain what will happen next, e.g. "Nothing is logged yet. The first entry appears after an admin approves a run." |

## 8. Non-Functional Requirements

| Category | Requirement |
|---|---|
| **Accuracy / grounding** | Verbatim quote check; counts computed in code; fee facts only from cited official sources. |
| **Determinism** | Structured outputs with schemas for every agent; prompts versioned in the repo; the same stored reviews give the same counts. |
| **Length control** | Hard checks: pulse ≤ 250 words, explainer ≤ 6 bullets, exactly 3 quotes, exactly 2 links, ≤ 5 themes. |
| **Safety** | No send capability anywhere. MCP only after approval. PII scrubbed. Admin actions passcode-protected. |
| **Performance** | A full run finishes in < 10 minutes (measured: about 7 minutes of agent time on Claude Opus 5.5). The dashboard loads in < 2 s. The live view updates within 2 s. |
| **Cost** | About **$3–3.50 per run** on Claude Opus 5.5 (every review with 4+ words is classified, about 3,400), using a separate Anthropic workspace with a spend limit. Tokens and cost shown per run. Only admins can start runs (max 2 manual runs per day); visitors' Run now is a free playback. |
| **Availability** | The public URL works at review time. Past runs stay viewable even if a new run fails. |
| **Observability** | Every agent event, tool call, LLM usage figure and MCP call is stored per run and visible in the UI. |
| **Secrets** | API keys, admin passcode, cron secret and MCP token live in Vercel environment variables. Never committed or sent to the browser. |
| **Accessibility** | Keyboard-navigable, labeled controls; status is shown with both color and text. |

## 9. Data Contracts

### 9.1 Insights (per run)
```json
{
  "run_date": "2026-11-29",
  "window": { "start": "2026-09-06", "end": "2026-11-29", "weeks": 12 },
  "review_count": 1240,
  "themes": [
    { "id": "T1", "label": "Pricing & charges confusion", "description": "Users surprised by deductions on sell orders",
      "count": 312, "share_pct": 25.2, "avg_rating": 1.8, "neg_share_pct": 71.0, "rank": 1 }
  ],
  "top_themes": ["T1", "T2", "T3"],
  "quotes": [{ "review_id": "gp_0182", "theme_id": "T1", "text": "verbatim text..." }],
  "fee_issue": {
    "fee_name": "DP charges",
    "confusion_summary": "Users believe Groww charges a hidden fee on every sell; it is a depository charge per scrip per day of sale.",
    "mention_count": 47,
    "evidence_review_ids": ["gp_0182", "gp_0410", "as_0977"]
  }
}
```

### 9.2 MCP `append_to_doc` arguments
```json
{
  "date": "2026-11-29",
  "top_themes": ["Pricing & charges confusion", "App performance", "KYC / onboarding"],
  "weekly_pulse": "<markdown, ≤250 words>",
  "identified_fee_issue": "DP charges on sell orders",
  "explanation_bullets": ["...", "..."],
  "source_links": ["https://...", "https://..."]
}
```

### 9.3 MCP `create_email_draft` arguments
```json
{
  "to": ["product-team@example.com", "support-team@example.com"],
  "subject": "Weekly Product Pulse + Customer Clarification — Week of 2026-11-29",
  "body_markdown": "## Weekly Product Pulse\n...\n\n---\n## Support Snippet: DP charges\n..."
}
```

## 10. Validation & Guardrails

Run by code (and used by the QA Critic agent) before approval. Any failure blocks approval: the writers retry up to 2 times, then the failure is shown to the operator, who can edit by hand.

| Check | Rule |
|---|---|
| Theme count | 1 ≤ themes ≤ 5; exactly 3 top themes |
| Quotes | Exactly 3; each a verbatim substring of its review's text; ≤ 40 words |
| Fee linkage | `mention_count ≥ N`; explainer `fee_name` equals the detected fee issue |
| Pulse | ≤ 250 words; all 4 sections; exactly 3 action ideas; no numbers absent from the insights |
| Explainer | ≤ 6 bullets; exactly 2 URLs; URLs on the domain allow-list; "Last checked:" present |
| Tone | No promotional, apologetic or advisory language (lexicon check + QA Critic) |
| PII | No phone, email or PAN patterns in any output |

**Official domain allow-list (initial):** `groww.in`, `sebi.gov.in`, `amfiindia.com`, `nseindia.com`, `bseindia.com`, `cdslindia.com`, `nsdl.co.in`, plus AMC domains as needed.

## 11. Sources (Deliverable: 4–6 URLs)

A curated **source library** (seeded in the repo) holds official pages for the likely fee topics (DP charges, exit load, brokerage, AMC, STT, stamp duty), each with URL, title, publisher and key facts. During a run, the Explainer Writer may also fetch allow-listed official pages (with the app's own fetch tool, restricted to official domains) to confirm current figures. The run page lists every source used. The README lists the 4–6 URLs behind the identified fee issue.

## 12. Tech Stack (summary; details in architecture.md)

| Layer | Choice |
|---|---|
| App framework | Next.js (App Router) + TypeScript, deployed on Vercel |
| Scheduling | Vercel Cron Jobs (weekly) + admin "Run now" |
| Durable orchestration | Vercel Workflow (durable steps with a human-approval pause) |
| Agents | Vercel AI SDK with **Claude Opus 5.5** (`claude-opus-5-5`, adaptive thinking; effort set per agent) for all agents and classification. The model layer stays provider-neutral; Groq remains configurable per agent. |
| MCP | Official MCP TypeScript SDK v2 (`@modelcontextprotocol/server` + `/client`): in-app MCP server (Streamable HTTP) + MCP client |
| Database | Postgres (Neon via Vercel Marketplace) + Drizzle ORM |
| Review fetching | `google-play-scraper`, `app-store-scraper` (npm) |
| UI | Tailwind CSS + shadcn/ui (Base UI); agent graph drawn with plain CSS (no graph library) |

## 13. Deliverables Checklist

| # | Deliverable | Where |
|---|---|---|
| D1 | **Working prototype link** (Vercel URL) + optional ≤ 3-min demo video | README |
| D2 | Weekly product pulse (MD) | Dashboard + download; committed copy in `deliverables/` |
| D3 | Notes/Doc snippet showing the appended entry | `/pulse-log` + screenshot |
| D4 | Email draft text / screenshot | `/drafts` + screenshot |
| D5 | Reviews CSV sample | `/reviews` downloads (seed dataset + scraped + per run); committed copy in `deliverables/` |
| D6 | Source list (4–6 URLs) | Run page + README |
| D7 | README: how to run, **where MCP approval happens**, **what fee issue was identified** | `README.md` |

## 14. Success Metrics

| Metric | Target |
|---|---|
| Format compliance (all §10 checks pass after ≤ 2 revisions) | 100% |
| Quote fidelity (verbatim match) | 100% |
| Fee-issue relevance (a human agrees the evidence reviews are about that fee) | ≥ 80% |
| Theme quality (human rates labels "distinct and accurate") | ≥ 4/5 |
| Explainer factual accuracy against cited sources | 100% (manual check) |
| MCP actions without approval | 0 |
| Emails sent | 0 (no send capability exists) |
| Scheduled runs that complete (to the approval step) | ≥ 95% |
| A visitor can understand the workflow from the live view without help | Qualitative, from visitor feedback |

## 15. Demo Script (≤ 3 min)

1. **(0:00–0:20)** Open the public URL: dashboard with the latest pulse and next scheduled run.
2. **(0:20–1:20)** Click **Run now** and watch the **Live Workflow view**: Collector fetches reviews; Theme Analyst and Fee Investigator work in parallel (tool calls visible); Quote Curator verifies quotes; writers draft; QA Critic sends one revision back.
3. **(1:20–1:50)** The run pauses at **Awaiting approval**. Open the approval page and show the exact MCP payloads.
4. **(1:50–2:30)** Edit one line, approve the doc, then approve the email. The MCP Tool-Call Log shows the requests and responses.
5. **(2:30–2:50)** Open the Pulse Log (appended entry) and Email Drafts ("Draft, not sent").
6. **(2:50–3:00)** Recap: weekly schedule, identified fee issue, sources.

## 16. Risks & Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Review scrapers break or are rate-limited | No fresh data | Continue on stored reviews and the committed seed dataset; developer can re-run the backfill script locally |
| App-store terms of service | Compliance | Public reviews only, low volume, weekly, for education and prototyping; no redistribution beyond the sample |
| LLM invents quotes or numbers | Loss of credibility | Verbatim check in code; counts in code; QA Critic + validators |
| Fee explainer has outdated amounts | Misinforms | Official sources fetched at run time; "Last checked"; manual check at approval |
| No clear fee confusion in the week's data | Step 3 can't be grounded | Run stops before approval with a clear status; never makes up a fee |
| A run exceeds serverless time limits | Run fails mid-way | Durable workflow steps, each well under the limit; resumable |
| A public URL invites abuse (runs that burn the free quota) | Daily limits exhausted | Admin passcode for Run now; 2 manual runs per day; token use shown per run |
| LLM cost and rate limits | Unexpected spend; interrupted runs | Separate Anthropic workspace with a spend limit; runs are admin-only; visitors get playback; token-aware pacing from rate-limit headers; classification capped at 1,500 reviews (stratified sample, labeled as estimates); durable steps resume after waits |
| Open models are weaker at long tool loops and strict rules | More QA revisions or NEEDS_ATTENTION runs | Code validators + QA Critic; switch a struggling agent to Claude by config |
| Prompt injection inside reviews | Bad actions | Agents have no side-effect tools; MCP runs only from approved payloads; reviews treated as data |
| Accidental email send | Comms incident | No send tool exists; drafts stored in-app only |

## 17. Assumptions

- The product is **Groww** (carried over from Milestone 4).
- Public reviews can be fetched weekly; the seed dataset covers the first run and any scraper outage.
- The app runs on Vercel with a Postgres database and an Anthropic API key configured (Google credentials are optional).
- One weekly run (about $1.90) plus occasional admin runs fit the workspace spend limit.
- Simulated doc and email targets behind a real MCP server and real MCP calls meet the brief (§2.1).

## 18. Decisions & Open Questions

**Decided**
1. Doc target: in-app **Pulse Log** via MCP, mirrored to a **real Google Doc** when Google is connected.
2. Approval UI: **web page** in the app (no Streamlit, no CLI).
3. Email: in-app **drafts only**, mirrored to **Gmail drafts** when Google is connected; placeholder team aliases; no sending.
4. Stack: **Next.js + TypeScript on Vercel (Hobby plan)**.
5. LLM: **Claude Opus 5.5** for all agents (Groq's free tier was too slow: about 45 minutes per run under its rate limits). Billed to a separate Anthropic workspace with a spend limit.
6. Review sources: **both Play Store and App Store**.
7. Schedule: **Monday 09:00 IST** (on Hobby, Vercel cron may fire at any point within that hour).

**Open**
1. Week-over-week deltas on the dashboard once several runs exist (v2)?

## 19. Milestones

| # | Milestone | Exit criteria |
|---|---|---|
| M1 | Skeleton deployed | Next.js app on Vercel, DB connected, admin passcode, `/about` page live |
| M2 | Collection | Weekly cron + Run now; reviews fetched, deduped, PII-scrubbed; seed dataset loaded; CSV downloads |
| M3 | Agents | All agents produce valid structured outputs; validators pass on sample data |
| M4 | Live workflow view | Graph + timeline update live; playback of finished runs; visitors' Run now plays the latest run |
| M5 | Approval + MCP | Approval page; MCP server + client; Pulse Log and Drafts pages; tool-call log |
| M6 | Hardening | Rate limits, error states, accessibility pass, cost display |
| M7 | Deliverables | README, screenshots, demo video, committed deliverable copies, public link shared |

## 20. Future Enhancements (v2+)

- Week-over-week trend deltas and theme drift alerts.
- Slack MCP tool to post the approved pulse to a channel.
- Email or Slack notification when a run is waiting for approval.
- Multiple fee issues ranked, with a growing explainer library.
