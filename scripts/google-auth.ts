/**
 * One-time Google sign-in for the optional Google Doc + Gmail draft targets.
 * Needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET (a "Desktop app" OAuth client) in .env.
 * Opens a local callback, exchanges the code, and writes GOOGLE_REFRESH_TOKEN into .env.
 * The token is never printed.
 *
 *   npm run google:auth
 */
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { GOOGLE_SCOPES } from "../lib/google/client";

const clientId = process.env.GOOGLE_CLIENT_ID;
const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
if (!clientId || !clientSecret) {
  console.error("Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to .env first (OAuth client type: Desktop app).");
  process.exit(1);
}

const port = 53682;
const redirectUri = `http://127.0.0.1:${port}/callback`;
const state = randomBytes(16).toString("hex");
const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
  client_id: clientId,
  redirect_uri: redirectUri,
  response_type: "code",
  scope: GOOGLE_SCOPES.join(" "),
  access_type: "offline",
  prompt: "consent",
  state,
})}`;

function saveToEnv(token: string) {
  const path = ".env";
  const current = readFileSync(path, "utf8");
  const line = `GOOGLE_REFRESH_TOKEN=${token}`;
  const next = /^GOOGLE_REFRESH_TOKEN=.*$/m.test(current) ? current.replace(/^GOOGLE_REFRESH_TOKEN=.*$/m, line) : `${current.trimEnd()}\n${line}\n`;
  writeFileSync(path, next);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", redirectUri);
  // Short link that's easy to open from a terminal; it just redirects to Google's consent page.
  if (url.pathname === "/" || url.pathname === "/start") return void res.writeHead(302, { location: authUrl }).end();
  if (url.pathname !== "/callback") return void res.writeHead(404).end();
  const done = (msg: string, code = 0) => {
    res.writeHead(200, { "content-type": "text/plain" }).end(msg);
    console.log(msg);
    server.close();
    process.exitCode = code;
  };
  if (url.searchParams.get("state") !== state) return done("State mismatch. Run the script again.", 1);
  const code = url.searchParams.get("code");
  if (!code) return done(`Google returned: ${url.searchParams.get("error") ?? "no code"}`, 1);
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, grant_type: "authorization_code" }),
  });
  const data = (await tokenRes.json()) as { refresh_token?: string; error_description?: string };
  if (!data.refresh_token) return done(`No refresh token: ${data.error_description ?? tokenRes.status}`, 1);
  saveToEnv(data.refresh_token);
  done("Connected. GOOGLE_REFRESH_TOKEN was saved to .env. You can close this tab.");
});

server.listen(port, "127.0.0.1", () => {
  console.log("Open this link, sign in with the Google account that owns the Doc, and allow access:\n");
  console.log(`  http://127.0.0.1:${port}/start\n`);
});
