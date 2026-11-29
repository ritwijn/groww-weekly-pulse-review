import { describe, expect, it } from "vitest";
import { memoryEmitter, preparePayload } from "@/lib/events";
import { emptyRateState, parseDuration, stateFromHeaders, waitMsFor } from "@/lib/llm/rate-limit";

const now = new Date("2026-11-30T10:00:00Z");

describe("parseDuration", () => {
  it.each([
    ["7.66s", 7660],
    ["2m59.56s", 179_560],
    ["1h2m3s", 3_723_000],
    ["250ms", 250],
    ["12", 12_000],
  ])("parses %s", (input, ms) => expect(parseDuration(input)).toBe(ms));

  it("returns null for missing or garbage values", () => {
    expect(parseDuration(undefined)).toBeNull();
    expect(parseDuration("soon")).toBeNull();
  });
});

describe("stateFromHeaders", () => {
  it("reads Groq headers case-insensitively", () => {
    const s = stateFromHeaders(
      {
        "X-RateLimit-Remaining-Tokens": "1200",
        "x-ratelimit-reset-tokens": "30s",
        "x-ratelimit-remaining-requests": "998",
        "x-ratelimit-reset-requests": "1m26.4s",
      },
      now,
    );
    expect(s.remainingTokens).toBe(1200);
    expect(s.tokensResetAt?.toISOString()).toBe("2026-11-30T10:00:30.000Z");
    expect(s.remainingRequests).toBe(998);
    expect(s.requestsResetAt?.toISOString()).toBe("2026-11-30T10:01:26.400Z");
  });

  it("reads Anthropic rate-limit headers", () => {
    const s = stateFromHeaders(
      {
        "anthropic-ratelimit-input-tokens-remaining": "25000",
        "anthropic-ratelimit-input-tokens-reset": "2026-11-30T10:00:20Z",
        "anthropic-ratelimit-requests-remaining": "49",
        "anthropic-ratelimit-requests-reset": "2026-11-30T10:01:00Z",
      },
      now,
    );
    expect(s.remainingTokens).toBe(25000);
    expect(s.tokensResetAt?.toISOString()).toBe("2026-11-30T10:00:20.000Z");
    expect(s.remainingRequests).toBe(49);
  });

  it("turns retry-after into a block", () => {
    expect(stateFromHeaders({ "retry-after": "17" }, now).blockedUntil?.toISOString()).toBe("2026-11-30T10:00:17.000Z");
  });

  it("returns nothing when headers are absent", () => {
    expect(stateFromHeaders(undefined, now)).toEqual({});
  });
});

describe("waitMsFor", () => {
  it("is zero with no information", () => {
    expect(waitMsFor(emptyRateState(), 5000, now)).toBe(0);
  });

  it("waits for the token window when the call won't fit", () => {
    const s = { ...emptyRateState(), remainingTokens: 1000, tokensResetAt: new Date("2026-11-30T10:00:12Z") };
    expect(waitMsFor(s, 5000, now)).toBe(12_000);
    expect(waitMsFor(s, 500, now)).toBe(0);
  });

  it("waits for daily requests and explicit blocks, taking the longest", () => {
    const s = {
      ...emptyRateState(),
      remainingRequests: 0,
      requestsResetAt: new Date("2026-11-30T12:00:00Z"),
      blockedUntil: new Date("2026-11-30T10:00:30Z"),
    };
    expect(waitMsFor(s, 1, now)).toBe(2 * 3_600_000);
  });

  it("ignores resets that are already in the past", () => {
    const s = { ...emptyRateState(), remainingTokens: 0, tokensResetAt: new Date("2026-11-30T09:59:00Z") };
    expect(waitMsFor(s, 100, now)).toBe(0);
  });
});

describe("event payloads", () => {
  it("re-scrubs PII in nested strings", () => {
    expect(preparePayload({ tool: "x", output: { quote: "call 9876543210" } })).toEqual({
      tool: "x",
      output: { quote: "call [REDACTED]" },
    });
  });

  it("truncates oversized payloads with a hash", () => {
    const big = preparePayload({ text: "a".repeat(20_000) });
    expect(big.truncated).toBe(true);
    expect(typeof big.sha256).toBe("string");
    expect(String(big.preview).length).toBeLessThan(8 * 1024);
  });

  it("memory emitter records prepared events", async () => {
    const emit = memoryEmitter();
    await emit("qa-critic", "warning", { message: "mail a@b.com" });
    expect(emit.events).toEqual([{ agentId: "qa-critic", type: "warning", payload: { message: "mail [REDACTED]" } }]);
  });
});
