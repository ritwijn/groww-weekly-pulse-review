/**
 * Optional Google targets for the two MCP tools: append to a real Google Doc and save a real
 * Gmail draft. Used only when GOOGLE_* variables are set. Only the Docs batchUpdate and Gmail
 * drafts.create endpoints are called; nothing here can send mail.
 */
import { serverEnv } from "@/lib/env-core";

export const GOOGLE_SCOPES = [
  "https://www.googleapis.com/auth/documents",
  "https://www.googleapis.com/auth/gmail.compose",
];

export type GoogleResult =
  { ok: true; url: string } | { ok: false; error: string } | { ok: false; skipped: true };

export function googleConfig() {
  const env = serverEnv();
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.GOOGLE_REFRESH_TOKEN) return null;
  return {
    clientId: env.GOOGLE_CLIENT_ID,
    clientSecret: env.GOOGLE_CLIENT_SECRET,
    refreshToken: env.GOOGLE_REFRESH_TOKEN,
    docId: env.GOOGLE_DOC_ID ? docIdFrom(env.GOOGLE_DOC_ID) : undefined,
  };
}

/** Accepts a bare document ID or a full docs.google.com URL. */
export function docIdFrom(value: string): string {
  return value.match(/\/document\/d\/([\w-]+)/)?.[1] ?? value.trim();
}

async function accessToken(cfg: NonNullable<ReturnType<typeof googleConfig>>): Promise<string> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      refresh_token: cfg.refreshToken,
      grant_type: "refresh_token",
    }),
    signal: AbortSignal.timeout(10_000),
  });
  const data = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    error?: string;
    error_description?: string;
  };
  if (!res.ok || !data.access_token)
    throw new Error(`Google sign-in failed: ${data.error_description ?? data.error ?? res.status}`);
  return data.access_token;
}

async function googleError(res: Response): Promise<string> {
  const data = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
  return data.error?.message ?? `HTTP ${res.status}`;
}

const failure = (e: unknown): GoogleResult => ({
  ok: false,
  error: e instanceof Error ? e.message : String(e),
});

export type GoogleReadResult =
  { ok: true; text: string } | { ok: false; error: string } | { ok: false; skipped: true };

/** Reads the configured Google Doc as plain text (documents.get; read-only). */
export async function readGoogleDocText(): Promise<GoogleReadResult> {
  const cfg = googleConfig();
  if (!cfg?.docId) return { ok: false, skipped: true };
  try {
    const token = await accessToken(cfg);
    const res = await fetch(`https://docs.googleapis.com/v1/documents/${encodeURIComponent(cfg.docId)}`, {
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return { ok: false, error: `Google Docs: ${await googleError(res)}` };
    const doc = (await res.json()) as {
      body?: { content?: { paragraph?: { elements?: { textRun?: { content?: string } }[] } }[] };
    };
    const text = (doc.body?.content ?? [])
      .flatMap((block) => block.paragraph?.elements ?? [])
      .map((el) => el.textRun?.content ?? "")
      .join("");
    return { ok: true, text };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/** Appends text to the end of the configured Google Doc. */
export async function appendToGoogleDoc(text: string): Promise<GoogleResult> {
  const cfg = googleConfig();
  if (!cfg?.docId) return { ok: false, skipped: true };
  try {
    const token = await accessToken(cfg);
    const res = await fetch(
      `https://docs.googleapis.com/v1/documents/${encodeURIComponent(cfg.docId)}:batchUpdate`,
      {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({ requests: [{ insertText: { endOfSegmentLocation: {}, text } }] }),
        signal: AbortSignal.timeout(15_000),
      },
    );
    if (!res.ok) return { ok: false, error: `Google Docs: ${await googleError(res)}` };
    return { ok: true, url: `https://docs.google.com/document/d/${cfg.docId}/edit` };
  } catch (e) {
    return failure(e);
  }
}

/** Builds an RFC 2822 message (plain text, UTF-8) for a Gmail draft. */
export function rfc2822(to: string[], subject: string, body: string): string {
  const encodedSubject = `=?UTF-8?B?${Buffer.from(subject, "utf8").toString("base64")}?=`;
  return [
    `To: ${to.join(", ")}`,
    `Subject: ${encodedSubject}`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: 8bit",
    "",
    body,
  ].join("\r\n");
}

/** Saves a draft in the connected Gmail account. Drafts stay drafts; this never sends. */
export async function createGmailDraft(to: string[], subject: string, body: string): Promise<GoogleResult> {
  const cfg = googleConfig();
  if (!cfg) return { ok: false, skipped: true };
  try {
    const token = await accessToken(cfg);
    const raw = Buffer.from(rfc2822(to, subject, body), "utf8").toString("base64url");
    const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/drafts", {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ message: { raw } }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return { ok: false, error: `Gmail: ${await googleError(res)}` };
    const data = (await res.json()) as { message?: { id?: string } };
    return { ok: true, url: `https://mail.google.com/mail/u/0/#drafts?compose=${data.message?.id ?? ""}` };
  } catch (e) {
    return failure(e);
  }
}
