import { describe, expect, it } from "vitest";
import {
  createSessionToken,
  hashPasscode,
  rateLimitKey,
  verifyPasscode,
  verifySessionToken,
} from "@/lib/auth/crypto";

const SECRET = "a".repeat(32);

describe("passcode hashing", () => {
  const stored = hashPasscode("correct horse battery");

  it("accepts the right passcode", () => {
    expect(verifyPasscode("correct horse battery", stored)).toBe(true);
  });

  it("rejects a wrong passcode", () => {
    expect(verifyPasscode("correct horse battery!", stored)).toBe(false);
  });

  it("rejects malformed stored hashes", () => {
    expect(verifyPasscode("x", "not-a-hash")).toBe(false);
    expect(verifyPasscode("x", "bcrypt$1$2$3$4$5")).toBe(false);
  });

  it("uses a random salt per hash", () => {
    expect(hashPasscode("same")).not.toBe(hashPasscode("same"));
  });
});

describe("session tokens", () => {
  const now = 1_700_000_000_000;

  it("round-trips a valid token", () => {
    const token = createSessionToken({ role: "admin", exp: now + 1000 }, SECRET);
    expect(verifySessionToken(token, SECRET, now)).toEqual({ role: "admin", exp: now + 1000 });
  });

  it("rejects an expired token", () => {
    const token = createSessionToken({ role: "admin", exp: now - 1 }, SECRET);
    expect(verifySessionToken(token, SECRET, now)).toBeNull();
  });

  it("rejects a token signed with another secret", () => {
    const token = createSessionToken({ role: "admin", exp: now + 1000 }, "b".repeat(32));
    expect(verifySessionToken(token, SECRET, now)).toBeNull();
  });

  it("rejects a tampered payload", () => {
    const token = createSessionToken({ role: "admin", exp: now + 1000 }, SECRET);
    const [, signature] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ role: "admin", exp: now + 10_000_000 })).toString("base64url");
    expect(verifySessionToken(`${forged}.${signature}`, SECRET, now)).toBeNull();
  });

  it("rejects missing and malformed tokens", () => {
    expect(verifySessionToken(undefined, SECRET, now)).toBeNull();
    expect(verifySessionToken("", SECRET, now)).toBeNull();
    expect(verifySessionToken("a.b.c", SECRET, now)).toBeNull();
    expect(verifySessionToken("nodot", SECRET, now)).toBeNull();
  });
});

describe("rate limit keys", () => {
  it("never contains the raw client id", () => {
    const key = rateLimitKey("login", "203.0.113.7");
    expect(key.startsWith("login:")).toBe(true);
    expect(key).not.toContain("203.0.113.7");
  });

  it("is stable per client", () => {
    expect(rateLimitKey("login", "1.2.3.4")).toBe(rateLimitKey("login", "1.2.3.4"));
  });
});
