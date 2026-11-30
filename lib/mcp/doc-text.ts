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
