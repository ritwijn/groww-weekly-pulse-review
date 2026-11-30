import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { loadArtifact } from "@/lib/analysis/run-data";
import { db } from "@/lib/db";
import { formatNumber } from "@/lib/format";
import { latestCompletedRunWithOutputs } from "@/lib/queries/runs";
import type { Insights } from "@/lib/schemas";
import { Panel, PageTitle, Pill } from "@/components/kit";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const metadata: Metadata = { title: "How it works" };

type StepKind = "Tool step" | "Agent" | "Human gate";

const steps: { name: string; kind: StepKind; does: string; output: string }[] = [
  { name: "Collector", kind: "Tool step", does: "Fetches new Play Store and App Store reviews, removes personal details, stores them.", output: "Collection report" },
  { name: "Theme Analyst", kind: "Agent", does: "Samples and searches reviews, defines up to 5 themes, has every review sorted into one, revises if themes overlap.", output: "Themes + top 3" },
  { name: "Fee Investigator", kind: "Agent", does: "Scans for fee-related complaints and finds the fee users misunderstand most.", output: "Fee issue" },
  { name: "Quote Curator", kind: "Agent", does: "Picks 3 quotes for the top themes; each must pass a word-for-word check in code.", output: "3 verbatim quotes" },
  { name: "Pulse Writer", kind: "Agent", does: "Writes the weekly pulse (≤250 words) from the insights.", output: "Weekly pulse" },
  { name: "Explainer Writer", kind: "Agent", does: "Explains the fee in ≤6 bullets using official sources only.", output: "Fee explainer" },
  { name: "QA Critic", kind: "Agent", does: "Runs the checks and sends specific fixes back to the writers (max 2 rounds).", output: "Pass / revise" },
  { name: "Publisher", kind: "Agent", does: "Prepares the two MCP tool calls. Its tools only queue them; they can't run anything.", output: "Proposed MCP calls" },
  { name: "Admin approval", kind: "Human gate", does: "An admin approves, edits, or rejects each proposed action separately.", output: "Decision" },
  { name: "MCP Executor", kind: "Tool step", does: "Calls the app's MCP server with exactly the approved payload.", output: "Pulse Log entry, email draft" },
];

const kindVariant: Record<StepKind, "default" | "secondary" | "outline"> = {
  Agent: "default",
  "Tool step": "secondary",
  "Human gate": "outline",
};

export default function AboutPage() {
  return (
    <>
      <PageTitle
        eyebrow={<Pill tone="indigo" dot>Architecture</Pill>}
        title="How it works"
        description="Every Monday at 09:00 IST, a team of AI agents turns Groww's public app reviews into an internal product pulse and a sourced fee explainer. Nothing leaves the app until a person approves it."
      />

      <Panel aria-labelledby="pipeline" className="mb-8 p-6">
        <h2 id="pipeline" className="mb-4 font-heading text-lg font-semibold">
          The workflow
        </h2>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">#</TableHead>
              <TableHead>Step</TableHead>
              <TableHead>Kind</TableHead>
              <TableHead>What it does</TableHead>
              <TableHead>Output</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {steps.map((step, i) => (
              <TableRow key={step.name}>
                <TableCell className="text-muted-foreground">{i + 1}</TableCell>
                <TableCell className="font-medium">{step.name}</TableCell>
                <TableCell>
                  <Badge variant={kindVariant[step.kind]}>{step.kind}</Badge>
                </TableCell>
                <TableCell className="whitespace-normal">{step.does}</TableCell>
                <TableCell className="whitespace-normal text-muted-foreground">{step.output}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <p className="mt-3 text-xs text-muted-foreground">
          Theme Analyst and Fee Investigator run in parallel, as do the two writers. &ldquo;Agent&rdquo; steps
          use an LLM and choose their own tool calls; &ldquo;Tool step&rdquo; steps are plain code.
        </p>
      </Panel>

      <div className="grid gap-8 md:grid-cols-2">
        <Panel aria-labelledby="approval" className="p-6">
          <h2 id="approval" className="mb-3 font-heading text-lg font-semibold">
            Where approval happens
          </h2>
          <ul className="list-disc space-y-2 pl-5 text-sm">
            <li>
              Each run pauses at <strong>Awaiting approval</strong>. The approval page shows the exact MCP tool
              calls and their arguments.
            </li>
            <li>The doc entry and the email draft are approved separately. Approve, edit, or reject each.</li>
            <li>
              Approval is bound to a fingerprint (SHA-256) of the payload. If anything changes after approval,
              the call is refused.
            </li>
            <li>Only an admin with the passcode can approve. Everyone else sees a read-only view.</li>
          </ul>
        </Panel>

        <Panel aria-labelledby="mcp" className="p-6">
          <h2 id="mcp" className="mb-3 font-heading text-lg font-semibold">
            How MCP is used
          </h2>
          <ul className="list-disc space-y-2 pl-5 text-sm">
            <li>
              The app hosts an MCP server with exactly two tools: <code>append_to_doc</code> and{" "}
              <code>create_email_draft</code>.
            </li>
            <li>After approval, the app&rsquo;s MCP client calls them over HTTP. Every request and response is logged on the run page.</li>
            <li>
              Results appear on the <strong>Pulse Log</strong> and <strong>Email Drafts</strong> pages.
            </li>
            <li>
              <strong>No email is ever sent.</strong> There is no send tool, route, or status anywhere in the
              system.
            </li>
          </ul>
        </Panel>
      </div>

      <Panel aria-labelledby="fee" className="mt-8 p-6">
        <h2 id="fee" className="mb-3 font-heading text-lg font-semibold">
          Identified fee issue
        </h2>
        <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
          <LatestFeeIssue />
        </Suspense>
      </Panel>
    </>
  );
}

async function LatestFeeIssue() {
  await connection();
  const latest = await latestCompletedRunWithOutputs();
  if (!latest) {
    return <p className="text-sm text-muted-foreground">Filled in after the first completed run, with the evidence count and official sources.</p>;
  }
  const insights = await loadArtifact<Insights>(db(), latest.run.id, "insights");
  const fee = insights?.fee_issue;
  if (!fee) return null;
  return (
    <div className="space-y-2 text-sm">
      <p>
        <span className="font-medium">{fee.fee_name}</span>, mentioned in {formatNumber(fee.mention_count)} reviews in the last 12 weeks.
      </p>
      <p className="text-muted-foreground">{fee.confusion_summary}</p>
      <p>
        Official sources:{" "}
        {latest.explainer.explainer.source_urls.map((u, i) => (
          <span key={u}>
            {i > 0 && " · "}
            <a className="underline underline-offset-4" href={u} target="_blank" rel="noopener noreferrer">
              {u}
            </a>
          </span>
        ))}
      </p>
      <Link className="underline underline-offset-4" href={`/runs/${latest.run.id}`}>
        See the run that found it
      </Link>
    </div>
  );
}
