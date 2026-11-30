/** Environment parsing without Next.js imports, so workflow steps and scripts can use it. */
import { z } from "zod";

/** Optional string where a blank value (e.g. `GOOGLE_DOC_ID=`) counts as unset. */
const optionalString = z.preprocess((v) => (v === "" ? undefined : v), z.string().min(1).optional());

const ServerEnvSchema = z.object({
  DATABASE_URL: z.string().url(),
  ADMIN_PASSCODE_HASH: z.string().startsWith("scrypt:"),
  SESSION_SECRET: z.string().min(32, "SESSION_SECRET must be at least 32 characters"),
  CRON_SECRET: z.string().min(16),
  MCP_INTERNAL_TOKEN: z.string().min(32),
  /** Optional: Groq (free tier) for agents switched to it. */
  GROQ_API_KEY: z.string().min(1).optional(),
  /** Optional: only needed if an agent is configured to use Claude. */
  ANTHROPIC_API_KEY: z.string().min(1).optional(),
  APP_BASE_URL: z.string().url().optional(),
  /** Optional: real Google Doc + Gmail draft targets for the MCP tools (see README). */
  GOOGLE_CLIENT_ID: optionalString,
  GOOGLE_CLIENT_SECRET: optionalString,
  GOOGLE_REFRESH_TOKEN: optionalString,
  GOOGLE_DOC_ID: optionalString,
});

export type ServerEnv = z.infer<typeof ServerEnvSchema>;

let cached: ServerEnv | undefined;

/**
 * Validated server environment. Parsed lazily so `next build` doesn't need
 * runtime secrets; throws a readable error naming the missing variables.
 */
export function serverEnv(): ServerEnv {
  if (cached) return cached;
  const parsed = ServerEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const problems = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid server environment: ${problems}`);
  }
  cached = parsed.data;
  return cached;
}

/** Where the app's own MCP server is reachable: APP_BASE_URL, else the Vercel production URL. */
export function appBaseUrl(): string {
  const env = serverEnv();
  if (env.APP_BASE_URL) return env.APP_BASE_URL;
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  return "http://localhost:3000";
}

export function providerKeys() {
  const env = serverEnv();
  return { groq: env.GROQ_API_KEY, anthropic: env.ANTHROPIC_API_KEY };
}
