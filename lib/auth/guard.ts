import "server-only";
import { isSameOrigin, jsonError } from "@/lib/http";
import { requireAdmin, UnauthorizedError } from "./session";

/** Common checks for admin-only mutations: same origin (CSRF) and a valid admin session. */
export async function adminMutationGuard(request: Request): Promise<Response | null> {
  if (!isSameOrigin(request)) return jsonError(403, "Cross-origin request rejected");
  try {
    await requireAdmin();
    return null;
  } catch (error) {
    if (error instanceof UnauthorizedError) return jsonError(401, error.message);
    throw error;
  }
}
