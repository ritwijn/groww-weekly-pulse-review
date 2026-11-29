import "server-only";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { serverEnv } from "@/lib/env";
import { createSessionToken, verifySessionToken } from "./crypto";

export const SESSION_COOKIE = "gwp_admin";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export async function isAdmin(): Promise<boolean> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  // Expiry checks read the clock, so this must render at request time, never in a prerender.
  await connection();
  return verifySessionToken(token, serverEnv().SESSION_SECRET) !== null;
}

export async function startAdminSession(): Promise<void> {
  const exp = Date.now() + SESSION_TTL_MS;
  const token = createSessionToken({ role: "admin", exp }, serverEnv().SESSION_SECRET);
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    expires: new Date(exp),
  });
}

export async function endAdminSession(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
}

export class UnauthorizedError extends Error {
  constructor() {
    super("Admin passcode required");
    this.name = "UnauthorizedError";
  }
}

/** Call at the top of every mutating route handler or server action. */
export async function requireAdmin(): Promise<void> {
  if (!(await isAdmin())) throw new UnauthorizedError();
}
