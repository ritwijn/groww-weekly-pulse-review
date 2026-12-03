import type { AppendToDocArgs } from "./contracts";

/** The Pulse Log entry as plain text, for the Google Doc. */
export function docEntryText(args: AppendToDocArgs): string {
  return [
    "",
    `Week of ${args.date}`,
    "",
    args.weekly_pulse.replace(/^# .*\n+/, ""),
    "",
    `Fee issue: ${args.identified_fee_issue}`,
    ...args.explanation_bullets.map((b) => `• ${b}`),
    "",
    "Sources:",
    ...args.source_links,
    "",
    "────────────────────────",
    "",
  ].join("\n");
}

const squash = (s: string) => s.replace(/\s+/g, " ").trim();

/** True when the Google Doc's text already holds this entry (its week heading and the pulse's first line). */
export function docHasEntry(docText: string, args: AppendToDocArgs): boolean {
  const firstLine = args.weekly_pulse
    .replace(/^# .*\n+/, "")
    .split("\n")
    .map((l) => l.trim())
    .find(Boolean);
  const text = squash(docText);
  return text.includes(`Week of ${args.date}`) && (!firstLine || text.includes(squash(firstLine)));
}
