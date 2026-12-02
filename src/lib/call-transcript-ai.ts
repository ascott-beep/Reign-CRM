import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { isAiConfigured, aiClientConfig, logAiUsage } from "@/lib/ai-config";
import type { CandidateExtractedFields } from "@/lib/call-notes-suggestions";
import type { ClientExtractedFields, ExtractedTask } from "@/lib/call-notes-suggestions";

const MODEL = "claude-sonnet-5-5";
const TIMEOUT_MS = 45_000;
/** Round 8 fixes #2: read the first 30,000 words, not characters -- the
 * full transcript is always saved regardless, this only bounds what gets
 * sent to the model. No limit or message is ever shown to the user. */
const MAX_TRANSCRIPT_WORDS = 30_000;

function firstWords(text: string, limit: number): string {
  const words = text.split(/\s+/);
  return words.length <= limit ? text : words.slice(0, limit).join(" ");
}

export type CallReadSummary = { whatWasDiscussed: string; theirSituationOrBrief: string; nextSteps: string };

export type CallReadResult = {
  summary: CallReadSummary;
  candidateUpdates: CandidateExtractedFields | null;
  clientUpdates: ClientExtractedFields | null;
  tasks: ExtractedTask[];
  stageMove: string | null;
  /** Names/emails the AI noticed as being on the call -- used by the batch page to auto-match "who was the call with". */
  mentionedPeople: { name: string; email: string | null }[];
};

const EMPTY_RESULT: CallReadResult = {
  summary: { whatWasDiscussed: "", theirSituationOrBrief: "", nextSteps: "" },
  candidateUpdates: null,
  clientUpdates: null,
  tasks: [],
  stageMove: null,
  mentionedPeople: [],
};

function systemPrompt(kind: "candidate" | "client", recordLabel: string): string {
  const base = `You read call notes/transcripts for Atlas, a private-equity-focused executive search CRM. Extract only what \
the text actually says -- never guess or invent a value. Respond with nothing but a JSON object (no prose, no markdown \
fence) shaped exactly like:
{
  "summary": {
    "whatWasDiscussed": string (1-2 sentences, what the call covered),
    "theirSituationOrBrief": string (1-2 sentences),
    "nextSteps": string (1-2 sentences)
  },
  "candidateUpdates": { "notice": string, "base": string, "bonus": string, "equity": string, "preferredCountries": string } or null,
  "clientUpdates": { "estimatedFee": string, "chance": string, "expectedClose": string } or null,
  "brief": { "base": string, "reportsTo": string, "location": string, "mustHave": string } or null,
  "tasks": [ { "title": string, "ownerName": string or null, "dueDate": string or null (ISO yyyy-mm-dd) } ],
  "stageMove": string or null,
  "mentionedPeople": [ { "name": string, "email": string or null } ]
}
Use null/omit a sub-object entirely when nothing relevant was said. Every string field is plain text as said on the \
call (e.g. "6 months", "210000", "50", "sweet equity", "United Kingdom, Netherlands") -- never invent units or \
currency symbols that weren't said. "tasks" are concrete follow-ups someone committed to, each with its own owner \
when one was named (otherwise null) and a due date only when one was said or clearly implied (e.g. "by Thursday").`;

  if (kind === "candidate") {
    return `${base}\nThis call is with a candidate, ${recordLabel}. Only ever fill "candidateUpdates" and "stageMove" (a \
board column one of Longlist, Approached, Interested, Shortlist, Client interviews, Offer, Placed) -- never \
"clientUpdates" or "brief". Write "theirSituationOrBrief" as the candidate's own situation (notice, what they're \
looking for), not a brief.`;
  }
  return `${base}\nThis is a client call about ${recordLabel}. Only ever fill "clientUpdates", "brief" and "stageMove" \
(the opportunity/mandate's own stage name, e.g. "Qualified") -- never "candidateUpdates". Write \
"theirSituationOrBrief" as the client's brief for the role (what they need), not a candidate's situation.`;
}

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

function strOrUndef(v: unknown): string | undefined {
  return typeof v === "string" && v.trim().length > 0 ? v.trim() : undefined;
}

function toResult(raw: Record<string, unknown>): CallReadResult {
  const summaryRaw = (raw.summary ?? {}) as Record<string, unknown>;
  const summary: CallReadSummary = {
    whatWasDiscussed: strOrUndef(summaryRaw.whatWasDiscussed) ?? "",
    theirSituationOrBrief: strOrUndef(summaryRaw.theirSituationOrBrief) ?? "",
    nextSteps: strOrUndef(summaryRaw.nextSteps) ?? "",
  };

  const candidateRaw = raw.candidateUpdates as Record<string, unknown> | null | undefined;
  const candidateUpdates: CandidateExtractedFields | null = candidateRaw
    ? {
        notice: strOrUndef(candidateRaw.notice),
        base: strOrUndef(candidateRaw.base),
        bonus: strOrUndef(candidateRaw.bonus),
        equity: strOrUndef(candidateRaw.equity),
        preferredCountries: strOrUndef(candidateRaw.preferredCountries),
      }
    : null;

  const clientRaw = raw.clientUpdates as Record<string, unknown> | null | undefined;
  const briefRaw = raw.brief as Record<string, unknown> | null | undefined;
  const clientUpdates: ClientExtractedFields | null =
    clientRaw || briefRaw
      ? {
          estimatedFee: strOrUndef(clientRaw?.estimatedFee),
          chance: strOrUndef(clientRaw?.chance),
          expectedClose: strOrUndef(clientRaw?.expectedClose),
          brief: briefRaw
            ? {
                base: strOrUndef(briefRaw.base),
                reportsTo: strOrUndef(briefRaw.reportsTo),
                location: strOrUndef(briefRaw.location),
                mustHave: strOrUndef(briefRaw.mustHave),
              }
            : undefined,
        }
      : null;

  const tasks: ExtractedTask[] = Array.isArray(raw.tasks)
    ? raw.tasks
        .filter((t): t is Record<string, unknown> => Boolean(t) && typeof t === "object")
        .map((t) => ({ title: strOrUndef(t.title) ?? "", ownerName: strOrUndef(t.ownerName), dueDate: strOrUndef(t.dueDate) }))
        .filter((t) => t.title.length > 0)
    : [];

  const mentionedPeople = Array.isArray(raw.mentionedPeople)
    ? raw.mentionedPeople
        .filter((p): p is Record<string, unknown> => Boolean(p) && typeof p === "object")
        .map((p) => ({ name: strOrUndef(p.name) ?? "", email: strOrUndef(p.email) ?? null }))
        .filter((p) => p.name.length > 0)
    : [];

  return {
    summary,
    candidateUpdates,
    clientUpdates,
    tasks,
    stageMove: strOrUndef(raw.stageMove) ?? null,
    mentionedPeople,
  };
}

/**
 * Round 8 Part E's one server-side AI helper for reading a call (brief,
 * "Put AI calls behind one server helper with a timeout and a clear error
 * toast"), mirroring `cv-extraction.ts`'s pattern exactly: only runs when
 * `isAiConfigured()` (callers must check first; this throws otherwise),
 * timeout via AbortController, token usage logged the same way.
 *
 * When `skipExtraction` is set (the pasted text already reads as a prepared
 * summary -- see `looksLikePreparedSummary`), this still asks for
 * suggestions but is told to leave the summary alone; the caller keeps the
 * user's own text as the summary either way and only uses `summary` from
 * here when it isn't skipping.
 */
export async function readCallTranscript(input: {
  transcriptText: string;
  kind: "candidate" | "client";
  recordLabel: string;
  skipSummary?: boolean;
}): Promise<CallReadResult> {
  if (!isAiConfigured()) throw new Error("AI is not configured for this workspace yet.");

  const { apiKey, baseURL } = aiClientConfig();
  const client = new Anthropic({ apiKey, baseURL, timeout: TIMEOUT_MS });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const userText = input.skipSummary
      ? `This text is already a prepared summary, not a raw transcript -- leave "summary" as three empty strings and only fill the suggestion fields (candidateUpdates/clientUpdates/brief/tasks/stageMove/mentionedPeople).\n\n${input.transcriptText}`
      : input.transcriptText;

    const message = await client.messages.create(
      {
        model: MODEL,
        max_tokens: 2000,
        system: systemPrompt(input.kind, input.recordLabel),
        messages: [{ role: "user", content: firstWords(userText, MAX_TRANSCRIPT_WORDS) }],
      },
      { signal: controller.signal },
    );

    const text = message.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n");

    logAiUsage("call-transcript", { inputTokens: message.usage?.input_tokens ?? 0, outputTokens: message.usage?.output_tokens ?? 0 });

    const parsed = extractJsonObject(text);
    return parsed ? toResult(parsed) : EMPTY_RESULT;
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("Reading the call timed out. Try again, or save it as a note.");
    }
    throw error instanceof Error ? error : new Error("Could not read the call.");
  } finally {
    clearTimeout(timer);
  }
}
