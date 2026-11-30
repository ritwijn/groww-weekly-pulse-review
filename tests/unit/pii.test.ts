import { describe, expect, it } from "vitest";
import { containsPii, scrubPii } from "@/lib/collect/pii";

describe("scrubPii", () => {
  it.each([
    ["mail me at ravi.k@gmail.com please", "mail me at [REDACTED] please"],
    ["paid to ravi@okaxis yesterday", "paid to [REDACTED] yesterday"],
    ["my pan ABCDE1234F is blocked", "my pan [REDACTED] is blocked"],
    ["call 9876543210 now", "call [REDACTED] now"],
    ["call +91 98765 43210 now", "call [REDACTED] now"],
    ["call +91-9876543210", "call [REDACTED]"],
    ["aadhaar 1234 5678 9012 linked", "aadhaar [REDACTED] linked"],
    ["account no 123456789012", "account no [REDACTED]"],
    ["ticket no 28820536 still open", "ticket no [REDACTED] still open"],
    ["Tickets: #28670803, #28860831.", "Tickets: #[REDACTED], #[REDACTED]."],
    ["thanks @ Sandeep Singh for nothing", "thanks [REDACTED] for nothing"],
  ])("redacts %s", (input, expected) => {
    expect(scrubPii(input)).toBe(expected);
  });

  it.each([
    "DP charges of 15.93 rupees per sell",
    "lost 5000 in 2 days",
    "version 5.12.3 crashes",
    "brokerage is 20 or 0.05% whichever is lower",
    "since 2021 I use this app",
    "rated 4 stars after 12345 attempts",
    "lost 150000 in one trade",
    "@groww please fix this",
    "dear @Groww team",
    "Week of 2026-11-30",
    "Last checked: 2026-11-30",
  ])("keeps ordinary numbers in %s", (input) => {
    expect(scrubPii(input)).toBe(input);
  });

  it("detects remaining PII", () => {
    expect(containsPii("reach me at 9876543210")).toBe(true);
    expect(containsPii("exit load of 1% was charged")).toBe(false);
  });

  it("is safe to call repeatedly (no shared regex state)", () => {
    expect(containsPii("a@b.com")).toBe(true);
    expect(containsPii("a@b.com")).toBe(true);
  });
});
