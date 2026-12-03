import "server-only";

/**
 * Round 8 Part E "Add call notes" drop zone: ".docx, .txt, .vtt (Teams and
 * Zoom), .srt, .pdf, and Otter or Fireflies exports". Otter/Fireflies
 * exports are plain .txt or .docx with speaker labels (brief: "so your
 * .txt/.docx handling already covers them") -- there's no separate vendor
 * branch here on purpose.
 *
 * Round 8 fixes #1: mammoth and the PDF reader are both imported dynamically,
 * inside the function that needs them, not at module top level. A PDF parser
 * that pulls in pdfjs-dist's *browser* build (as the original pdf-parse v2
 * dependency did here) references DOMMatrix at module-evaluation time, which
 * doesn't exist on Vercel's Node runtime -- and because this module used to
 * import it eagerly, that crashed every server action bundled with this one
 * on the page, including saving a call note and uploading a CV, not just
 * PDF transcript reads. `unpdf` is used instead of pdf-parse: it defaults to
 * a "serverless" PDF.js build made for exactly this (no canvas, no DOMMatrix).
 */
const TEXT_EXTENSIONS = new Set(["txt", "vtt", "srt"]);

function extOf(filename: string): string {
  const match = /\.([^.]+)$/.exec(filename);
  return match ? match[1]!.toLowerCase() : "";
}

/** Strips WebVTT's header/cue numbers/timestamps -- a "simple regex", per the brief, not a full parser. */
function stripVtt(raw: string): string {
  return raw
    .replace(/^WEBVTT.*$/m, "")
    .split(/\r?\n/)
    .filter((line) => {
      const t = line.trim();
      if (!t) return false;
      if (/^\d+$/.test(t)) return false; // bare cue number
      if (/^\d{2}:\d{2}(:\d{2})?[.,]\d{3}\s*-->\s*\d{2}:\d{2}(:\d{2})?[.,]\d{3}/.test(t)) return false; // timestamp line
      if (/^NOTE\b/.test(t)) return false;
      return true;
    })
    .join("\n")
    .trim();
}

/** Strips SRT's cue numbers/timestamps the same way. */
function stripSrt(raw: string): string {
  return raw
    .split(/\r?\n/)
    .filter((line) => {
      const t = line.trim();
      if (!t) return false;
      if (/^\d+$/.test(t)) return false;
      if (/^\d{2}:\d{2}:\d{2}[.,]\d{3}\s*-->\s*\d{2}:\d{2}:\d{2}[.,]\d{3}/.test(t)) return false;
      return true;
    })
    .join("\n")
    .trim();
}

export class TranscriptExtractionError extends Error {}

/**
 * Extracts plain text from a dropped file so it can populate the "Transcript
 * or notes" textarea. Supported formats per the brief: .txt/.vtt/.srt are
 * read as plain text (vtt/srt timestamps and cue numbers stripped with a
 * simple regex -- "don't overdesign this"); .docx goes through `mammoth`
 * (added as a dependency for this round -- nothing already in package.json
 * did real docx text extraction); .pdf goes through `pdf-parse` (also newly
 * added -- the existing CV-extraction code sends PDF bytes to Claude
 * directly rather than extracting plain text locally, so there was nothing
 * to reuse there). Anything else throws, so the caller can show a clear
 * error instead of the file silently vanishing.
 */
export async function extractTextFromFile(input: { buffer: Buffer; mimeType: string; filename: string }): Promise<string> {
  const ext = extOf(input.filename);

  if (input.mimeType === "application/pdf" || ext === "pdf") {
    try {
      const { extractText, getDocumentProxy } = await import("unpdf");
      const doc = await getDocumentProxy(new Uint8Array(input.buffer));
      const { text } = await extractText(doc, { mergePages: true });
      return text.trim();
    } catch {
      throw new TranscriptExtractionError("Could not read that PDF.");
    }
  }

  if (input.mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" || ext === "docx") {
    try {
      const mammoth = (await import("mammoth")).default;
      const result = await mammoth.extractRawText({ buffer: input.buffer });
      return result.value.trim();
    } catch {
      throw new TranscriptExtractionError("Could not read that Word document.");
    }
  }

  if (ext === "vtt") return stripVtt(input.buffer.toString("utf-8"));
  if (ext === "srt") return stripSrt(input.buffer.toString("utf-8"));
  if (ext === "txt" || input.mimeType === "text/plain" || TEXT_EXTENSIONS.has(ext)) {
    return input.buffer.toString("utf-8").trim();
  }

  // Unrecognised type (e.g. .doc, audio) -- a clear error rather than a
  // silent no-op textarea per the brief ("a dropped file should populate
  // the textarea, not silently vanish").
  throw new TranscriptExtractionError(`"${input.filename}" isn't a format call notes can read yet. Try .docx, .txt, .vtt, .srt or .pdf.`);
}

export function wordCount(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

/**
 * Round 8 Part E item 2: "If the pasted text already reads as a prepared
 * summary rather than a raw transcript, keep the user's own text as the
 * summary and only run extraction for the suggestions." There's no ground
 * truth to detect this against, so this is a judgement-call heuristic
 * (documented in the build report), not a precise classifier:
 *
 * - A raw transcript from a call of any real length reads as many short,
 *   alternating speaker turns ("Name: ..." on its own line, repeated) --
 *   that shape is the strongest signal either way, so it's checked first.
 * - Short of that, a prepared summary is comparatively short (people don't
 *   hand-write a 4,000-word summary) and/or has heading-like structure
 *   (markdown headings, or several short Title-ish lines acting as
 *   section labels) that a transcript transcript never has.
 */
export function looksLikePreparedSummary(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;

  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const speakerTurnLines = lines.filter((l) => /^[A-Z][\w.' -]{0,40}:\s+\S/.test(l.trim()));
  const speakerTurnRatio = lines.length > 0 ? speakerTurnLines.length / lines.length : 0;
  // Many lines that read as "Speaker: said something" is the shape of a
  // transcript, however long or short -- never a prepared summary.
  if (speakerTurnRatio > 0.3 && speakerTurnLines.length >= 4) return false;

  const words = wordCount(trimmed);
  const hasHeadings = /^#{1,3}\s+\S/m.test(trimmed) || /^(what was discussed|their situation|their brief|next steps|summary)\s*:?\s*$/im.test(trimmed);

  if (hasHeadings) return true;
  if (words <= 400) return true;
  return false;
}
