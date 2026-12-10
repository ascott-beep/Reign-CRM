import { describe, it, expect } from "vitest";
import { looksLikePreparedSummary, wordCount } from "@/lib/call-transcript-text";

function repeatWords(word: string, count: number): string {
  return Array.from({ length: count }, () => word).join(" ");
}

describe("looksLikePreparedSummary", () => {
  it("treats a short write-up with no speaker turns as a prepared summary", () => {
    const text = "Had a good catch-up with the candidate today. They're still keen, notice period is three months, open to London or remote.";
    expect(looksLikePreparedSummary(text)).toBe(true);
  });

  it("treats a short transcript with speaker turns as a real transcript", () => {
    const text = "Adam: How's the search going?\nSam: Really well, two offers on the table already.";
    expect(looksLikePreparedSummary(text)).toBe(false);
  });

  it("never treats a long transcript as a prepared summary, even without speaker-turn colons", () => {
    // Round 11 A10: this is the production bug -- a real transcript long
    // enough that no one would have typed it as a quick write-up, but in a
    // format (no "Name: " colon before each turn) the speaker-turn check
    // alone doesn't recognise.
    const longTranscript = repeatWords("word", 600);
    expect(wordCount(longTranscript)).toBeGreaterThan(400);
    expect(looksLikePreparedSummary(longTranscript)).toBe(false);
  });

  it("returns false for empty text", () => {
    expect(looksLikePreparedSummary("")).toBe(false);
    expect(looksLikePreparedSummary("   ")).toBe(false);
  });
});
