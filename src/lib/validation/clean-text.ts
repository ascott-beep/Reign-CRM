/**
 * Round 5 Part A item 13 — strips em/en dashes from free-text input on
 * save, replacing them with " · " (same convention as the no-dash rule for
 * source code), so new dashes can't creep back into stored data the way the
 * one-off backfill (prisma/backfill-clean-dashes.ts) had to clean up.
 */
const DASH_RE = /\s*[—–]\s*/g;

export function cleanDashes(value: unknown): unknown {
  if (typeof value !== "string") return value;
  return value.replace(DASH_RE, " · ").replace(/ {2,}/g, " ");
}

const EMPTY_TO_UNDEFINED = (v: unknown) => (v === "" ? undefined : v);

/**
 * Round 6 Part A item 2 (P1) — accepts a bare domain or profile path (like
 * "linkedin.com/in/..." or "halcyonpartners.com") and adds https:// so the
 * user never has to type a protocol. Shared by every URL-ish field (Website,
 * LinkedIn) instead of each validation schema reimplementing it.
 */
export function addProtocol(v: unknown): unknown {
  const value = EMPTY_TO_UNDEFINED(v);
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  if (trimmed === "") return undefined;
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}
