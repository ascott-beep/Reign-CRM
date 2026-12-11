/**
 * Pack C review round 3 (item G): a call's summary can be valid *JSON* --
 * the right keys, a non-empty "whatWasDiscussed" -- and still not actually
 * be a summary: the AI (or an older save path) can write the raw transcript
 * straight into "whatWasDiscussed". That's still broken and still needs
 * repairing, so this is checked everywhere a summary is read, not only
 * whether it parses.
 *
 * No "server-only" here -- used by call-summary-repair.ts (server) and
 * timeline.tsx (client) alike. `sourceText` (the activity's own transcript
 * or body text) is only ever available server-side; the two content-shape
 * checks below work from the summary text alone and apply everywhere.
 */
export function looksLikeRawTranscriptDump(whatWasDiscussed: string, nextSteps: string[], sourceText?: string | null): boolean {
  const text = whatWasDiscussed.trim();
  if (!text) return false; // empty is its own, separate case (item A) -- not this check's job.

  if (sourceText) {
    const src = sourceText.trim();
    const prefixLen = Math.min(120, src.length, text.length);
    if (src && prefixLen > 20 && src.slice(0, prefixLen) === text.slice(0, prefixLen)) return true;
  }

  // A speaker label or a timestamp (e.g. "Adam Scott 00:00", "Tom:") anywhere in the text --
  // a real summary is prose about the call, never formatted like the transcript itself.
  if (/(?:^|\n)\s*[A-Z][\w.' -]{0,40}:\s+\S/.test(text)) return true;
  if (/\b\d{1,2}:\d{2}(?::\d{2})?\b/.test(text)) return true;

  // A long wall of text with no committed next steps at all reads like a transcript dump, not a 2-4 sentence summary.
  if (nextSteps.length === 0 && text.length > 800) return true;

  return false;
}
