import { hostAllowed } from "@/lib/validate/checks";

const TIMEOUT_MS = 15_000;
const MAX_REDIRECTS = 3;
const MAX_BYTES = 2_000_000;
const MAX_TEXT_CHARS = 6_000;

export interface FetchedPage {
  url: string;
  title: string;
  text: string;
  fetchedAt: string;
}

/** Strips a page to readable text. Crude on purpose: we only need facts, not layout. */
export function htmlToText(html: string): { title: string; text: string } {
  const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").replace(/\s+/g, " ").trim();
  const text = html
    .replace(/<(script|style|noscript|svg|nav|footer|header)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|div|li|h[1-6]|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#8377;|&#x20b9;/gi, "₹")
    .replace(/&[a-z]+;/gi, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
  return { title, text };
}

/**
 * Fetches an official page for the Explainer Writer. Only https URLs on the allow-list are
 * fetched, and every redirect hop is re-checked so a redirect can't lead off the list.
 */
export async function fetchOfficialPage(url: string, fetchImpl: typeof fetch = fetch): Promise<FetchedPage> {
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!hostAllowed(current)) throw new Error(`${current} is not on the official-domain allow-list`);
    const res = await fetchImpl(current, {
      redirect: "manual",
      headers: { "User-Agent": "Mozilla/5.0 (compatible; review-pulse/1.0)", Accept: "text/html,text/plain" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      if (!location) throw new Error(`Redirect without a location from ${current}`);
      current = new URL(location, current).toString();
      continue;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status} from ${current}`);
    const type = res.headers.get("content-type") ?? "";
    if (!/text\/(html|plain)/.test(type)) throw new Error(`Unsupported content type ${type || "unknown"} at ${current}`);
    const body = (await res.text()).slice(0, MAX_BYTES);
    const { title, text } = htmlToText(body);
    return { url: current, title, text: text.slice(0, MAX_TEXT_CHARS), fetchedAt: new Date().toISOString() };
  }
  throw new Error(`Too many redirects from ${url}`);
}
