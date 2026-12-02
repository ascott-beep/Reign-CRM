import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { isAiConfigured, aiClientConfig, logAiUsage } from "@/lib/ai-config";

const MODEL = "claude-sonnet-5-5";
const TIMEOUT_MS = 30_000;

export type CvExtractedFields = {
  fullName: string | null;
  currentRole: string | null;
  company: string | null;
  email: string | null;
  mobile: string | null;
  linkedin: string | null;
  location: string | null;
  sectors: string[];
  peBackedRolesCount: number | null;
  exitsDelivered: number | null;
  deals: string[];
  qualifications: string[];
  languages: string[];
};

const EMPTY_FIELDS: CvExtractedFields = {
  fullName: null,
  currentRole: null,
  company: null,
  email: null,
  mobile: null,
  linkedin: null,
  location: null,
  sectors: [],
  peBackedRolesCount: null,
  exitsDelivered: null,
  deals: [],
  qualifications: [],
  languages: [],
};

/**
 * Round 8 Part D "Add from CVs", without the key: "take the name from the
 * file name". Strips the extension, trailing words like CV/Resume/Profile,
 * and common separators, e.g. "Nadia Hassan CV.pdf" -> "Nadia Hassan",
 * "CV_final_v3.pdf" -> "CV final v3" (best effort -- there's no name left to
 * find once the whole stem is noise words, so the caller treats an empty
 * result as "name not found" the same as the AI path would).
 */
export function deriveNameFromFilename(filename: string): string {
  const stem = filename.replace(/\.[^/.]+$/, "");
  const words = stem
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter((w) => !/^(cv|resume|resumes|profile|final|draft|copy|v\d+|version|updated|latest|scan|doc|document)$/i.test(w));
  return words.join(" ").trim();
}

const SYSTEM_PROMPT = `You read CVs/resumes for Atlas, a private-equity-focused executive search CRM. Extract only what the \
document actually states -- never guess or invent a value. Respond with nothing but a JSON object (no prose, no \
markdown fence) shaped exactly like:
{
  "fullName": string or null,
  "currentRole": string or null,
  "company": string or null,
  "email": string or null,
  "mobile": string or null,
  "linkedin": string or null (the handle or URL as written),
  "location": string or null,
  "sectors": string[] (industries/sectors the person has worked in),
  "peBackedRolesCount": number or null (how many private-equity-backed roles they have held),
  "exitsDelivered": number or null (how many exits they have been part of),
  "deals": string[] (deal types mentioned, e.g. "buy and build", "carve-out", "exit", "refinancing", "IPO", "turnaround", "integration"),
  "qualifications": string[] (professional qualifications, e.g. "ACA", "ICAEW", "CFA"),
  "languages": string[] (languages spoken)
}
Use null (not an empty string) and [] (not null) where nothing is found. Numbers must be plain integers.`;

function extractJsonObject(text: string): Record<string, unknown> | null {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1] ?? text;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start === -1 || end === -1 || end < start) return null;
  try {
    const parsed = JSON.parse(candidate.slice(start, end + 1));
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function strArray(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim().length > 0).map((x) => x.trim()) : [];
}

function strOrNull(v: unknown): string | null {
  return typeof v === "string" && v.trim().length > 0 ? v.trim() : null;
}

function numOrNull(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return Math.round(v);
  if (typeof v === "string" && v.trim() && !Number.isNaN(Number(v))) return Math.round(Number(v));
  return null;
}

function toFields(raw: Record<string, unknown>): CvExtractedFields {
  return {
    fullName: strOrNull(raw.fullName),
    currentRole: strOrNull(raw.currentRole),
    company: strOrNull(raw.company),
    email: strOrNull(raw.email),
    mobile: strOrNull(raw.mobile),
    linkedin: strOrNull(raw.linkedin),
    location: strOrNull(raw.location),
    sectors: strArray(raw.sectors),
    peBackedRolesCount: numOrNull(raw.peBackedRolesCount),
    exitsDelivered: numOrNull(raw.exitsDelivered),
    deals: strArray(raw.deals),
    qualifications: strArray(raw.qualifications),
    languages: strArray(raw.languages),
  };
}

/**
 * The one server-side AI helper for CV extraction (brief, "Build ONE
 * server-side AI helper for this"). Used both by the CV card/Details-from-CV
 * dialog on a candidate record, and by the Add-from-CVs batch dialog's
 * name/role/email columns.
 *
 * Only runs when `isAiConfigured()` -- callers must check that first; this
 * throws if it isn't. Claude can read a PDF's pages directly as a "document"
 * content block, so that's supported in full. A Word document's bytes
 * aren't something this app can turn into text without a new parsing
 * dependency (out of scope for this round, see docx preview too), so a
 * non-PDF file throws a clear, specific error rather than silently
 * returning an empty result -- callers fall back to the no-AI filename path
 * for those files.
 */
export async function extractCvFields(input: { buffer: Buffer; mimeType: string; filename: string }): Promise<CvExtractedFields> {
  if (!isAiConfigured()) throw new Error("AI is not configured for this workspace yet.");
  if (input.mimeType !== "application/pdf") {
    throw new Error("CV detail extraction currently only reads PDF files.");
  }

  const { apiKey, baseURL } = aiClientConfig();
  const client = new Anthropic({ apiKey, baseURL, timeout: TIMEOUT_MS });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const message = await client.messages.create(
      {
        model: MODEL,
        max_tokens: 1500,
        system: SYSTEM_PROMPT,
        messages: [
          {
            role: "user",
            content: [
              { type: "document", source: { type: "base64", media_type: "application/pdf", data: input.buffer.toString("base64") } },
              { type: "text", text: `Extract the fields from this CV (file name: ${input.filename}).` },
            ],
          },
        ],
      },
      { signal: controller.signal },
    );

    const text = message.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n");

    logAiUsage("cv-extraction", { inputTokens: message.usage?.input_tokens ?? 0, outputTokens: message.usage?.output_tokens ?? 0 });

    const parsed = extractJsonObject(text);
    return parsed ? toFields(parsed) : EMPTY_FIELDS;
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("Reading the CV timed out. Try again.");
    }
    throw error instanceof Error ? error : new Error("Could not read the CV.");
  } finally {
    clearTimeout(timer);
  }
}
