import { AGENT_LABEL, type LiveEvent } from "./graph-model";

/** One event in plain words: a short title, a sentence, and optional lists (items, or reviews to quote). */
export interface EventDescription {
  title: string;
  text?: string;
  items?: string[];
  reviews?: { rating?: number; text: string }[];
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown) => (v == null ? "" : String(v));
const num = (v: unknown) => Number(v ?? 0);
const n = (v: unknown) => num(v).toLocaleString("en-IN");
const words = (s: string) => s.replace(/_/g, " ");
/** "1 review", "3 reviews". */
const count = (v: unknown, one: string, many = `${one}s`) => `${n(v)} ${num(v) === 1 ? one : many}`;
const secs = (ms: unknown) => `${Math.max(1, Math.round(num(ms) / 1000))} s`;
const agent = (id: unknown) => AGENT_LABEL[str(id)] ?? words(str(id));
/** Review text reaches agents wrapped in <review id="…"> tags; show it without them. */
const clean = (t: unknown) =>
  str(t)
    .replace(/<\/?review[^>]*>/g, "")
    .trim();
const stars = (r: unknown) => (r == null ? "" : `${r}★ `);

export function modelName(model: unknown): string {
  const m = str(model).split("/").pop() ?? "";
  const hit = m.match(/^claude-(\w+)-(\d+)(?:-(\d+))?$/);
  if (!hit) return m;
  const family = hit[1][0].toUpperCase() + hit[1].slice(1);
  return `Claude ${family} ${hit[2]}${hit[3] ? `.${hit[3]}` : ""}`;
}

function reviewList(v: unknown, max = 3) {
  return arr(v)
    .slice(0, max)
    .map((r) => ({ rating: obj(r).rating as number | undefined, text: clean(obj(r).text) }));
}

function toolCall(tool: string, input: Obj): string {
  switch (tool) {
    case "get_review_stats":
      return "Asked for review counts by week, rating and store.";
    case "sample_reviews":
      return `Asked for ${n(input.n)} random ${input.rating != null ? `${input.rating}★ ` : ""}${num(input.n) === 1 ? "review" : "reviews"}.`;
    case "keyword_scan":
      return "Scanned every review for fee-related words.";
    case "list_known_fees":
      return "Checked which fees have official sources on file.";
    case "search_reviews": {
      const phrases = arr(input.phrases).map((p) => `“${str(p)}”`);
      return `Searched reviews for ${phrases.join(", ") || "matching text"}${
        input.max_rating != null ? `, rated ${input.max_rating}★ or lower` : ""
      }.`;
    }
    case "get_reviews":
      return `Opened ${count(arr(input.ids).length, "review")}: ${arr(input.ids).map(str).join(", ")}.`;
    case "get_theme_stats":
      return "Asked for the count, share and average rating of each theme.";
    case "get_reviews_by_theme":
      return `Asked for ${count(input.limit, "review")} from theme ${str(input.theme_id)}${
        input.max_rating != null ? `, rated ${input.max_rating}★ or lower` : ""
      }.`;
    case "verify_quote":
      return `Checked a quote against review ${str(input.review_id)}.`;
    case "get_source_library":
      return `Asked for official sources on ${str(input.fee_topic) || "the fee"}.`;
    case "fetch_official_page":
      return `Opened ${str(input.url)}.`;
    case "count_words":
      return "Counted the words in the draft.";
    case "run_checks":
      return "Ran the automatic checks on both drafts.";
    case "propose_append_to_doc":
      return "Queued the Google Doc entry for approval.";
    case "propose_email_draft":
      return "Queued the email draft for approval.";
    default:
      return `Used ${words(tool)}.`;
  }
}

function toolResult(tool: string, p: Obj): EventDescription {
  const title = "Result";
  if (p.error) return { title, text: `${words(tool)} failed: ${str(p.error)}` };
  const out = p.output;
  const o = obj(out);
  switch (tool) {
    case "classify_batch":
      return { title, text: `Sorted batch ${n(p.batch)}: ${count(p.reviews, "review")} put into themes.` };
    case "get_review_stats":
      return {
        title,
        text: `${n(o.total)} reviews in the window${o.classified_sample != null ? `, ${n(o.classified_sample)} of them analyzed` : ""}.`,
        items: arr(o.by_source).map(
          (s) => `${obj(s).source === "app_store" ? "App Store" : "Play Store"}: ${n(obj(s).n)}`,
        ),
      };
    case "sample_reviews":
    case "search_reviews":
    case "get_reviews_by_theme": {
      const rs = arr(o.reviews);
      return {
        title,
        text: `Got ${count(rs.length, "review")}${o.matching != null ? ` out of ${n(o.matching)} matching` : ""}.${rs.length > 3 ? " The first three:" : ""}`,
        reviews: reviewList(rs),
      };
    }
    case "get_reviews":
      return { title, text: `Read ${count(arr(out).length, "review")}.`, reviews: reviewList(out, 5) };
    case "keyword_scan":
      return {
        title,
        text: "Fee words found, by fee:",
        items: arr(out)
          .map(obj)
          .sort((a, b) => num(b.mentions) - num(a.mentions))
          .map(
            (f) => `${str(f.family)}: ${count(f.mentions, "mention")}, ${n(f.negative_mentions)} negative`,
          ),
      };
    case "list_known_fees":
      return {
        title,
        text: "Fees with official sources on file:",
        items: arr(out).map((f) => `${str(obj(f).fee_topic)}: ${count(obj(f).sources, "source")}`),
      };
    case "get_theme_stats":
      return {
        title,
        text: "Themes so far:",
        items: arr(out).map((t) => {
          const x = obj(t);
          return `${str(x.label)}: ${count(x.count, "review")} (${str(x.sharePct)}%), average ${str(x.avgRating)}★`;
        }),
      };
    case "verify_quote":
      return {
        title,
        text: o.ok
          ? `The quote matches the review word for word (${n(o.words)} words).`
          : `The quote doesn’t match the review${o.reason ? `: ${str(o.reason)}` : ""}.`,
      };
    case "get_source_library":
      return {
        title,
        text: "Official sources on file:",
        items: arr(out).map((s) => `${str(obj(s).title)}: ${str(obj(s).url)}`),
      };
    case "fetch_official_page":
      return {
        title,
        text: `Read “${str(o.title).replace(/&amp;/g, "&")}” (${n(str(o.text).length)} characters of text).`,
      };
    case "count_words":
      return {
        title,
        text: `${n(o.words)} words; the limit is ${n(o.limit)}.${num(o.words) > num(o.limit) ? " Over the limit, so it needs cutting." : ""}`,
      };
    case "run_checks": {
      const v = arr(o.violations);
      return v.length
        ? {
            title,
            text: `${v.length} check${v.length > 1 ? "s" : ""} failed:`,
            items: v.map((x) => str(obj(x).message)),
          }
        : { title, text: "Every automatic check passed." };
    }
    case "propose_append_to_doc":
    case "propose_email_draft":
      return { title, text: "Queued. Nothing is saved until a person approves it." };
    default:
      return { title, text: `${words(tool)} returned a result.` };
  }
}

function output(agentId: string, out: Obj): EventDescription {
  const title = "Output";
  switch (agentId) {
    case "fee-investigator":
      return { title, text: `Chose ${str(out.fee_name)}. ${str(out.confusion_summary)}` };
    case "theme-analyst":
      return {
        title,
        text: `Defined ${count(arr(out.themes).length, "theme")}:`,
        items: arr(out.themes).map((t) => `${str(obj(t).label)} (${str(obj(t).kind)})`),
      };
    case "quote-curator":
      return {
        title,
        text: "Picked these quotes:",
        reviews: arr(out.quotes).map((q) => ({ text: clean(obj(q).text) })),
      };
    case "pulse-writer":
      return {
        title,
        text: `Key observation: ${str(out.key_observation)} Actions:`,
        items: arr(out.action_ideas).map(str),
      };
    case "explainer-writer":
      return {
        title,
        text: `Wrote ${count(arr(out.bullets).length, "bullet")}:`,
        items: arr(out.bullets).map(str),
      };
    case "qa-critic":
      return {
        title,
        text:
          out.status === "revise"
            ? `Asked for revisions.${out.notes ? ` ${str(out.notes)}` : ""}`
            : `Approved both drafts.${out.notes ? ` ${str(out.notes)}` : ""}`,
        items: arr(out.fixes).map((f) => `${str(obj(f).target)}: ${str(obj(f).instruction)}`),
      };
    case "publisher":
      return { title, text: str(out.summary) };
    default:
      return { title, text: "Produced its output." };
  }
}

const STATE_WORDS: Record<string, string> = {
  QUEUED: "Queued",
  COLLECTING: "Collecting reviews",
  ANALYZING: "Analyzing reviews",
  WRITING: "Writing the drafts",
  REVIEWING: "Checking the drafts",
  PUBLISHING: "Preparing the actions",
  AWAITING_APPROVAL: "Waiting for approval",
  COMPLETED: "Completed",
  NEEDS_ATTENTION: "Needs attention",
  FAILED: "Failed",
};

/** Plain-language description of one event, for a node's details panel. */
export function describeEvent(e: LiveEvent): EventDescription {
  const p = e.payload;
  switch (e.type) {
    case "agent.started": {
      const tools = arr(p.tools).map((t) => words(str(obj(t).name)));
      return {
        title: "Started",
        text: p.model
          ? `Running on ${modelName(p.model)}${p.effort ? ` at ${str(p.effort)} effort` : ""}, with ${tools.length} tool${tools.length === 1 ? "" : "s"}: ${tools.join(", ")}.`
          : "Started.",
      };
    }
    case "agent.resumed":
      return { title: "Resumed", text: "Picked up again after a rate-limit wait." };
    case "agent.thinking":
      return { title: "Thinking", text: str(p.text) };
    case "tool.called": {
      const input = obj(p.input);
      const text = toolCall(str(p.tool), input);
      return p.tool === "verify_quote"
        ? { title: "Tool call", text, reviews: [{ text: clean(input.text) }] }
        : { title: "Tool call", text };
    }
    case "tool.result":
      return toolResult(str(p.tool), p);
    case "agent.output":
      return output(e.agentId, obj(p.output));
    case "agent.handoff":
      return {
        title: "Handed over",
        text: `Passed its work to the ${agent(p.to)}${p.fee ? `: ${str(p.fee)}, mentioned ${count(p.mentions, "time")}` : ""}${
          p.themes ? `: ${count(arr(p.themes).length, "theme")}` : ""
        }.`,
      };
    case "agent.finished": {
      const tokens = num(p.inputTokens) + num(p.outputTokens);
      return {
        title: "Finished",
        text: `Done in ${p.steps != null ? `${count(p.steps, "step")} and ` : ""}${secs(p.durationMs)}${tokens ? `, using ${n(tokens)} tokens` : ""}.`,
      };
    }
    case "agent.failed":
      return { title: "Failed", text: str(p.reason) || "Stopped with an error." };
    case "qa.revision_requested":
      return {
        title: "Revision requested",
        text: `Round ${n(p.round)}: sent the drafts back with ${count(arr(p.fixes).length, "fix", "fixes")}.`,
        items: arr(p.fixes).map(str),
      };
    case "approval.requested":
      return {
        title: "Waiting for approval",
        text: "The Google Doc entry and the email draft are queued for a person to approve.",
      };
    case "approval.decided":
      return {
        title: "Decision",
        text: `${p.action === "doc" ? "Google Doc entry" : "Email draft"} ${str(p.decision)}${p.version ? ` (version ${n(p.version)})` : ""}.`,
      };
    case "mcp.call":
      return {
        title: p.ok ? "Saved" : "Save failed",
        text: p.ok
          ? p.tool === "append_to_doc"
            ? "Added the entry to the Pulse Log and the Google Doc."
            : "Saved the email in Gmail drafts. It was not sent."
          : `${words(str(p.tool))} failed${p.error ? `: ${str(p.error)}` : ""}.`,
      };
    case "warning":
      return {
        title: "Note",
        text: p.waitMs
          ? `Rate limited; resuming in ${secs(p.waitMs)}.`
          : str(p.message) || "A warning was recorded.",
      };
    case "run.state":
      return { title: "Run", text: STATE_WORDS[str(p.state)] ?? words(str(p.state)) };
    default:
      return { title: words(e.type), text: str(p.message ?? p.reason) };
  }
}

/** The description rendered for the details panel, with the raw payload one click away. */
export function EventBody({ e }: { e: LiveEvent }) {
  const d = describeEvent(e);
  return (
    <div className="space-y-2">
      {d.text && <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">{d.text}</p>}
      {d.items && d.items.length > 0 && (
        <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed text-slate-700">
          {d.items.map((it, i) => (
            <li key={i}>{it}</li>
          ))}
        </ul>
      )}
      {d.reviews && d.reviews.length > 0 && (
        <ul className="space-y-1.5">
          {d.reviews.map((r, i) => (
            <li key={i} className="border-l-2 border-line pl-3 font-voice text-[15px] leading-snug text-ink">
              {r.rating != null && (
                <span className="mr-1 font-sans text-xs not-italic text-slate-500">{stars(r.rating)}</span>
              )}
              “{r.text}”
            </li>
          ))}
        </ul>
      )}
      {e.type !== "agent.thinking" && (
        <details className="group text-xs">
          <summary className="cursor-pointer select-none text-slate-500 hover:text-ink">Raw data</summary>
          <pre className="mt-1.5 max-h-64 overflow-auto rounded-md bg-ink p-2.5 leading-relaxed text-slate-300">
            {JSON.stringify(e.payload, null, 2)}
          </pre>
        </details>
      )}
    </div>
  );
}
