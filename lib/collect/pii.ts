/**
 * Removes personal details from review text before it is stored, shown, or sent to an LLM [CL-2].
 * Order matters: emails before UPI handles (both contain "@"), PAN before long digit runs.
 */
const REDACTED = "[REDACTED]";

const PATTERNS: RegExp[] = [
  // Email addresses
  /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
  // UPI handles, e.g. name@okaxis, 9876543210@ybl (no dot after the @ part)
  /\b[\w.-]{2,}@[A-Za-z]{2,}\b/g,
  // PAN: 5 letters, 4 digits, 1 letter
  /\b[A-Za-z]{5}\d{4}[A-Za-z]\b/g,
  // Indian mobile numbers, optional +91 / 0 prefix, optional spaces or dashes
  /(?:\+91[\s-]?|\b0)?\b[6-9]\d{4}[\s-]?\d{5}\b/g,
  // Long digit runs (account, Aadhaar, card, demat/BO IDs, support ticket numbers): 7+ digits,
  // allowing single spaces (Aadhaar style). Dashes aren't allowed, so dates like 2026-11-30 survive.
  // Ticket numbers link a review to a customer's support case.
  /\b\d(?: ?\d){6,}\b/g,
  // Names addressed with "@", e.g. "@ Sandeep Singh". Mentions of the company itself are kept.
  /@\s?(?!Groww\b)[A-Z][a-z]+(?:\s[A-Z][a-z]+)?/g,
];

export function scrubPii(text: string): string {
  return PATTERNS.reduce((acc, pattern) => acc.replace(pattern, REDACTED), text);
}

/** True if the text still contains something that looks like PII (used by output validators). */
export function containsPii(text: string): boolean {
  return PATTERNS.some((pattern) => {
    pattern.lastIndex = 0;
    const found = pattern.test(text);
    pattern.lastIndex = 0;
    return found;
  });
}
