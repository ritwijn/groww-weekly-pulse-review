import { AppendToDocArgs, CreateEmailDraftArgs } from "@/lib/mcp/contracts";
import { countWords } from "@/lib/render/markdown";
import type { Violation } from "@/lib/schemas";
import { appConfig } from "@/config/app";
import { checkPii, checkTone, hostAllowed } from "./checks";

/** Checks an edited proposal payload before it can be approved [AP-3]. */
export function validateEditedPayload(action: "doc" | "email", payload: unknown): { ok: true; payload: AppendToDocArgs | CreateEmailDraftArgs; violations: Violation[] } | { ok: false; error: string } {
  if (action === "doc") {
    const parsed = AppendToDocArgs.safeParse(payload);
    if (!parsed.success) return { ok: false, error: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
    const p = parsed.data;
    const v: Violation[] = [
      ...checkTone(p.weekly_pulse, "pulse"),
      ...checkPii(p.weekly_pulse, "pulse"),
      ...checkTone(p.explanation_bullets.join(" "), "explainer"),
      ...checkPii(p.explanation_bullets.join(" "), "explainer"),
    ];
    if (countWords(p.weekly_pulse) > appConfig.outputs.pulseMaxWords) {
      v.push({ check: "pulse_length", target: "pulse", message: `Pulse is over ${appConfig.outputs.pulseMaxWords} words` });
    }
    for (const url of p.source_links) {
      if (!hostAllowed(url)) v.push({ check: "explainer_domain", target: "explainer", message: `${url} is not an allow-listed official domain` });
    }
    return v.length ? { ok: false, error: v.map((x) => x.message).join("; ") } : { ok: true, payload: p, violations: [] };
  }
  const parsed = CreateEmailDraftArgs.safeParse(payload);
  if (!parsed.success) return { ok: false, error: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
  const v = [...checkPii(parsed.data.body_markdown, "pulse"), ...checkTone(parsed.data.body_markdown, "pulse")];
  return v.length ? { ok: false, error: v.map((x) => x.message).join("; ") } : { ok: true, payload: parsed.data, violations: [] };
}
