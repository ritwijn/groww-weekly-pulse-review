/**
 * Runs the analysis pipeline locally against the database in .env.local, using the real
 * LLM provider(s) from config/app.ts, and prints the event log as it goes.
 *
 * Usage: npm run pipeline:local
 */
import { config } from "dotenv";
import { asc, eq, gt, and } from "drizzle-orm";
import { appConfig } from "../config/app";
import { createDb } from "../lib/db/client";
import { agentEvents, llmUsage } from "../lib/db/schema";
import { assertKeysFor } from "../lib/llm/models";
import { analyzeUntilQa } from "../lib/pipeline/analyze";
import { loadArtifact } from "../lib/analysis/run-data";
import { runServices } from "../lib/runs/agent-context";
import { createRun, setRunState } from "../lib/runs/lifecycle";

config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });

async function main() {
  const db = createDb(process.env.DATABASE_URL!);
  const keys = { mistral: process.env.MISTRAL_API_KEY, groq: process.env.GROQ_API_KEY, anthropic: process.env.ANTHROPIC_API_KEY };
  assertKeysFor([...Object.values(appConfig.agents), appConfig.classification], keys);

  const runId = await createRun(db, "manual");
  console.log(`run ${runId}`);
  const s = runServices(db, runId, keys);

  let seq = 0;
  const tail = setInterval(async () => {
    const rows = await db.select().from(agentEvents).where(and(eq(agentEvents.runId, runId), gt(agentEvents.seq, seq))).orderBy(asc(agentEvents.seq));
    for (const e of rows) {
      seq = e.seq;
      console.log(`${String(e.seq).padStart(4)} ${e.agentId.padEnd(17)} ${e.type.padEnd(22)} ${JSON.stringify(e.payload).slice(0, 160)}`);
    }
  }, 1500);

  const started = Date.now();
  try {
    const outcome = await analyzeUntilQa(s, new Date(), async (ms) => {
      console.log(`… rate limited, waiting ${Math.ceil(ms / 1000)} s`);
      await new Promise((r) => setTimeout(r, ms));
    });
    console.log(`\noutcome: ${outcome} in ${Math.round((Date.now() - started) / 1000)} s`);
    if (outcome === "passed") {
      // This script stops after QA on purpose: the Publisher, the approval pause and the MCP calls
      // run only in the durable workflow (Run now / weekly cron), which can wait for a human.
      await s.emit("orchestrator", "warning", {
        message: "Local analysis run: stopped after QA. Publishing, approval and MCP run only via Run now or the weekly schedule.",
      });
      await setRunState(db, s.emit, runId, "COMPLETED");
    }
  } catch (error) {
    await setRunState(db, s.emit, runId, "FAILED", { error: error instanceof Error ? error.message : String(error) });
    throw error;
  } finally {
    await new Promise((r) => setTimeout(r, 2000));
    clearInterval(tail);
    const usage = await db.select().from(llmUsage).where(eq(llmUsage.runId, runId));
    const tokens = usage.reduce((t, u) => t + u.inputTokens + u.outputTokens, 0);
    console.log(`LLM calls: ${usage.length}, tokens: ${tokens}`);
    const pulse = await loadArtifact<{ markdown: string }>(db, runId, "pulse");
    const expl = await loadArtifact<{ markdown: string }>(db, runId, "explainer");
    if (pulse) console.log(`\n${pulse.markdown}`);
    if (expl) console.log(`\n${expl.markdown}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
