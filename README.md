# Groww Weekly Pulse & Fee Clarifier

Weekly AI agents that turn Groww app reviews into a product pulse and a sourced fee explainer, with human-approved MCP actions. Next.js on Vercel.

> **Status:** planning complete, implementation starting (Phase P0).

## What it does

Every Monday at 09:00 IST, a team of AI agents:

1. Collects recent Groww reviews from the Play Store and App Store.
2. Groups them into at most 5 themes and picks the top 3, with 3 verbatim user quotes.
3. Finds the fee or charge users misunderstand most.
4. Writes a ≤250-word **weekly product pulse** and a ≤6-bullet **fee explainer** with official sources.
5. Waits for a human to **approve** in the web app, then calls MCP tools to append to a Pulse Log and create an email draft. **No email is ever sent.**

Mentors can watch the agents work live and replay past runs.

## Docs

| Doc | Purpose |
|---|---|
| [Problem statement](docs/problemstatement.txt) | The brief |
| [PRD](docs/PRD.md) | What we're building and why |
| [Architecture](docs/architecture.md) | How it's built |
| [Implementation plan](docs/implementation.md) | Phased build plan |
| [Code quality](docs/code-quality.md) | Coding and review standards |

## Setup, running, and deliverables

Coming as the implementation progresses (see the [implementation plan](docs/implementation.md), phase P9).
