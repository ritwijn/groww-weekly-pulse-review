import { z } from "zod";
import { appConfig } from "@/config/app";
import { rateLimitKey, verifyPasscode } from "@/lib/auth/crypto";
import { consumeRateLimit, resetRateLimit } from "@/lib/auth/rate-limit";
import { endAdminSession, startAdminSession } from "@/lib/auth/session";
import { serverEnv } from "@/lib/env";
import { clientIp, isSameOrigin, jsonError } from "@/lib/http";

const LoginBody = z.object({ passcode: z.string().min(1).max(200) });

/** Log in with the admin passcode. */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return jsonError(403, "Cross-origin request rejected");

  const key = rateLimitKey("login", clientIp(request));
  const { loginAttemptsPerWindow, loginWindowMinutes } = appConfig.limits;
  const limit = await consumeRateLimit(key, loginAttemptsPerWindow, loginWindowMinutes);
  if (!limit.allowed) {
    return jsonError(429, `Too many attempts. Try again in ${loginWindowMinutes} minutes.`);
  }

  const body = LoginBody.safeParse(await request.json().catch(() => null));
  if (!body.success) return jsonError(400, "Passcode is required");

  if (!verifyPasscode(body.data.passcode, serverEnv().ADMIN_PASSCODE_HASH)) {
    return jsonError(401, "Incorrect passcode");
  }

  await resetRateLimit(key);
  await startAdminSession();
  return Response.json({ ok: true });
}

/** Log out. */
export async function DELETE(request: Request) {
  if (!isSameOrigin(request)) return jsonError(403, "Cross-origin request rejected");
  await endAdminSession();
  return Response.json({ ok: true });
}
