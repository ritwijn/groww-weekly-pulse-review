# Deliverables

All files come from the production run of **1 Dec 2026** (run `eee0e201`, manual, completed): 10,848 reviews in the 12-week window (8 Sep – 1 Dec 2026). 7,940 were left out (7,513 too short, 427 generic praise; they average 4.8★ and still count toward totals), and all **2,908** remaining reviews were classified. 173 model calls, 798,304 tokens, $5.56.

| # | Deliverable | File |
|---|---|---|
| 1 | Working prototype | https://groww-weekly-pulse-review-rho.vercel.app (click **Analyze reviews** to watch the agents) · [demo video (2:41)](demo.mp4) |
| 2 | Weekly product pulse | [`weekly_pulse_2026-12-01.md`](weekly_pulse_2026-12-01.md) (250 words) |
| 3 | Fee explainer | [`fee_explainer_2026-12-01.md`](fee_explainer_2026-12-01.md) (6 bullets, 2 official sources, "Last checked") |
| 4 | Notes/Doc snippet (appended entry) | [`pulse_log_entry.md`](pulse_log_entry.md) · live: [/pulse-log](https://groww-weekly-pulse-review-rho.vercel.app/pulse-log). Also appended to a Google Doc |
| 5 | Email draft | [`email_draft.md`](email_draft.md) · live: [/drafts](https://groww-weekly-pulse-review-rho.vercel.app/drafts). Also saved to Gmail drafts; never sent |
| 6 | Reviews CSV | [`reviews_analyzed.csv`](reviews_analyzed.csv): the 2,908 analyzed reviews (rating, date, source, text, theme), PII scrubbed, no usernames or IDs. Full datasets: [/reviews](https://groww-weekly-pulse-review-rho.vercel.app/reviews) |
| 7 | Source list (4–6 URLs) | [`sources.md`](sources.md) |
| 8 | README | [`../README.md`](../README.md) |

## Identified fee issue

**Brokerage: the per-order charge vs. the total charged per trade** (90 fee mentions in the window). Users think Groww's brokerage alone is ₹50–₹200+ per trade. Brokerage is a capped per-order fee; the bigger totals add statutory charges (STT, exchange charges, GST, stamp duty) and MTF costs.

## Theme legend

Themes are defined fresh each run by the Theme Analyst (5 at most, plus Other). Ranking weighs size, negativity and recency, so a smaller problem can outrank a large praise theme.

| Theme | Kind | Reviews | Share | Avg ★ | What it covers |
|---|---|---:|---:|---:|---|
| App lag, bugs, login failures and order glitches | Problem (top 1) | 478 | 16.4% | 1.9 | App, charts or prices lag, freeze or crash; logins fail; orders or SL/targets misbehave |
| Stuck funds, account/KYC issues and poor support | Problem (top 2) | 363 | 12.5% | 1.5 | Delayed withdrawals or deposits, missing money, blocked accounts, stuck KYC, unresolved support |
| Requests for new features and tools | Request (top 3) | 377 | 13.0% | 3.5 | iPad app, SWP, FDs, bar replay, chart templates, better trading and portfolio tools |
| High brokerage and unclear charges | Problem | 217 | 7.5% | 2.3 | Brokerage, MTF, GST or per-order charges feel high or are not shown clearly |
| Easy to use, beginner-friendly app | Praise | 1,187 | 40.8% | 4.9 | Simple, safe, good for beginners, investing and SIPs |
| Other | — | 286 | 9.8% | 2.5 | Reviews that fit none of the themes |

## How to re-run for a new week

- **Run it:** sign in as admin on the live site and click **Analyze reviews** (max 2 runs a day). The run fetches the latest reviews from both stores, uses the last 12 weeks, and stops at the approval page. Without the passcode, Analyze reviews plays back the latest run without calling any model.
- **Approve:** on the Approval page, approve the doc entry and the email draft. Only then are they appended to the Google Doc and saved as a Gmail draft.
- **Automatic (optional):** the weekly cron is off. Adding it back to `vercel.json` (see the main README) runs it every Monday at 09:00 IST.
- **Locally:** `npm run pipeline:local` runs the same pipeline against your own database (see [Running locally](../README.md#running-locally)).

## Screenshots

Screenshots and the demo video are from the live site on 1 Dec 2026, showing the 1 Dec run.

| File | What it shows |
|---|---|
| [`01_home.png`](screenshots/01_home.png) | Home: what the app does and the agent team |
| [`02_run_trace.png`](screenshots/02_run_trace.png) | The run's full trace: agent graph, timeline, metrics |
| [`03_approval_and_saved_links.png`](screenshots/03_approval_and_saved_links.png) | Approval page: payloads, checks, decisions, and where each output was saved |
| [`04_pulse_log_entry.png`](screenshots/04_pulse_log_entry.png) | The appended Pulse Log entry |
| [`05_email_draft.png`](screenshots/05_email_draft.png) | The email draft |
| [`06_reviews.png`](screenshots/06_reviews.png) | Reviews explorer and CSV downloads |
| [`07_run_now_approval_step.png`](screenshots/07_run_now_approval_step.png) | Analyze reviews: the run pauses at approval and shows the Google Doc entry and Gmail draft |
| [`08_run_now_results.png`](screenshots/08_run_now_results.png) | Analyze reviews: results after approval |
