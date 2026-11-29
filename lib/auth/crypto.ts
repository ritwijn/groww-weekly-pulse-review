/**
 * Pure crypto helpers for the admin passcode and session cookie.
 * No Next.js imports, so they are unit-testable in isolation.
 */
import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const SCRYPT = { N: 16384, r: 8, p: 1, keyLength: 64 } as const;

/**
 * Returns `scrypt:N:r:p:<salt b64url>:<hash b64url>`.
 * Uses `:` rather than `$` because .env loaders expand `$NAME` as a variable reference.
 */
export function hashPasscode(passcode: string, salt: Buffer = randomBytes(16)): string {
  const hash = scryptSync(passcode, salt, SCRYPT.keyLength, {
    N: SCRYPT.N,
    r: SCRYPT.r,
    p: SCRYPT.p,
  });
  return [
    "scrypt",
    SCRYPT.N,
    SCRYPT.r,
    SCRYPT.p,
    salt.toString("base64url"),
    hash.toString("base64url"),
  ].join(":");
}

export function verifyPasscode(passcode: string, stored: string): boolean {
  const parts = stored.split(":");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const [, n, r, p, saltB64, hashB64] = parts;
  const expected = Buffer.from(hashB64, "base64url");
  const actual = scryptSync(passcode, Buffer.from(saltB64, "base64url"), expected.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
  });
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export interface SessionPayload {
  role: "admin";
  /** Expiry, epoch milliseconds. */
  exp: number;
}

function sign(data: string, secret: string): string {
  return createHmac("sha256", secret).update(data).digest("base64url");
}

export function createSessionToken(payload: SessionPayload, secret: string): string {
  const data = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${data}.${sign(data, secret)}`;
}

/** Returns the payload if the signature is valid and the token hasn't expired, else null. */
export function verifySessionToken(
  token: string | undefined,
  secret: string,
  now: number = Date.now(),
): SessionPayload | null {
  if (!token) return null;
  const [data, signature, ...rest] = token.split(".");
  if (!data || !signature || rest.length > 0) return null;

  const expected = Buffer.from(sign(data, secret));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;

  try {
    const payload = JSON.parse(Buffer.from(data, "base64url").toString("utf8")) as Partial<SessionPayload>;
    if (payload.role !== "admin" || typeof payload.exp !== "number" || payload.exp <= now) return null;
    return { role: payload.role, exp: payload.exp };
  } catch {
    return null;
  }
}

/** Stable, non-reversible key for rate limiting so raw IPs are never stored. */
export function rateLimitKey(scope: string, clientId: string): string {
  return `${scope}:${createHash("sha256").update(clientId).digest("hex").slice(0, 32)}`;
}
