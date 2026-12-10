import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { isAiConfigured, aiClientConfig, logAiUsage } from "@/lib/ai-config";
import { formatMoney } from "@/lib/utils";
import { CANDIDATE_SITUATION_HEADINGS, CLIENT_SITUATION_HEADINGS } from "@/lib/call-summary-headings";
import type { CandidateExtractedFields } from "@/lib/call-notes-suggestions";
import type { ClientExtractedFields, ExtractedTask } from "@/lib/call-notes-suggestions";

const MODEL = "claude-sonnet-5-5";
const TIMEOUT_MS = 45_000;
/**
 * Round 11 A10: a real call -- summary, situation bullets for every heading
 * said on the call, next steps, candidate/client updates, a brief, several
 * tasks -- can genuinely need more than 2000 tokens of JSON. At 2000, a
 * detailed call's response could get cut off mid-object, which made
 * extractJsonObject fail below and silently hand back a blank summary with
 * no error shown anywhere (the Meritas Health Diagnostics production bug).
 * 4000 matches intelligence-claude-provider.ts, this codebase's other
 * AI call that extracts a similarly-sized structured result.
 */
/** Round 8 fixes #2: read the first 30,000 words, not characters -- the
 * full transcript is always saved regardless, this only bounds what gets
 * sent to the model. No limit or message is ever shown to the user. */
const MAX_TRANSCRIPT_WORDS = 30_000;

function firstWords(text: string, limit: number): string {
  const words = text.split(/\s+/);
  return words.length <= limit ? text : words.slice(0, limit).join(" ");
}

export type SummarySection = { heading: string; bullets: string[] };
export type CallReadSummary = { whatWasDiscussed: string; situationSections: SummarySection[]; nextSteps: string[] };

export type CallReadResult = {
  summary: CallReadSummary;
  candidateUpdates: CandidateExtractedFields | null;
  clientUpdates: ClientExtractedFields | null;
  tasks: ExtractedTask[];
  stageMove: string | null;
  /** Names/emails the AI noticed as being on the call -- used by the batch page to auto-match "who was the call with". */
  mentionedPeople: { name: string; email: string | null }[];
};

function todayLine(occurredAtIso: string): string {
  const d = new Date(occurredAtIso);
  const weekday = d.toLocaleDateString("en-GB", { weekday: "long", timeZone: "Europe/London" });
  const dateStr = d.toLocaleDateString("en-CA", { timeZone: "Europe/London" }); // yyyy-mm-dd
  return `This call happened on ${weekday}, ${dateStr} -- treat that as "today" for resolving any relative date mentioned on the call (e.g. "by Friday", "next Thursday", "in two weeks") to an exact ISO date on or after it.`;
}

function systemPrompt(kind: "candidate" | "client", recordLabel: string, consultantName: string, occurredAtIso: string, summaryCurrency: string): string {
  const situationHeadings = kind === "candidate" ? CANDIDATE_SITUATION_HEADINGS : CLIENT_SITUATION_HEADINGS;
  const situationKeys = situationHeadings.map((h) => `"${h.key}"`).join(", ");
  const situationDescription = situationHeadings.map((h) => `"${h.key}" (${h.heading})`).join(", ");

  const base = `You read call notes/transcripts for Atlas, a private-equity-focused executive search CRM. Extract only what \
the text actually says -- never guess or invent a value. Respond with nothing but a JSON object (no prose, no markdown \
fence) shaped exactly like:
{
  "summary": {
    "whatWasDiscussed": string (2-4 sentences, a real summary of what the call covered -- never the transcript copied in),
    "situation": { ${situationKeys}: string[] } (each is a list of short bullet points; omit a key or leave it [] when \
nothing was said for it -- never pad a section with a placeholder bullet just to fill it),
    "nextSteps": string[] (one bullet per committed action, each written "who to do what, day date", e.g. \
"Adam to send the Bracken brief, Fri 5 Dec")
  },
  "candidateUpdates": { "notice": string, "base": string, "bonus": string, "equity": string, "preferredCountries": string } or null,
  "clientUpdates": { "estimatedFee": string, "chance": string, "expectedClose": string } or null,
  "brief": { "base": string, "reportsTo": string, "location": string, "mustHave": string } or null,
  "tasks": [ { "title": string, "ownerName": string, "dueDate": string or null (ISO yyyy-mm-dd) } ],
  "stageMove": string or null,
  "mentionedPeople": [ { "name": string, "email": string or null } ]
}
The "situation" keys available for this call are: ${situationDescription}. Use only those keys.

${todayLine(occurredAtIso)}

Money, as recruiters say it on a call: expand shorthand to the full number before writing "base"/"estimatedFee" -- \
"150 base" means a base salary of 150000, "95k" means 95000. Write bonus/chance/probability as a bare percentage \
number -- "bonus up to 40 percent" means 40. Never write commas, currency symbols, or the word "thousand" in these \
numeric fields, and never invent a value that wasn't said -- just digits; "candidateUpdates"/"clientUpdates"/"brief" \
are the only fields that stay bare digits like this. Anywhere else an amount is mentioned -- a "summary.situation" \
or "summary.nextSteps" bullet -- write it formatted the way a person reads it out loud, in this currency: \
${summaryCurrency}. For example, a hundred and fifty thousand is written "${formatMoney(150000, summaryCurrency)}", \
directly in front of what it's for (e.g. "Base ${formatMoney(150000, summaryCurrency)}") -- never a bare number, and \
never a word like "of" between the label and the figure. For "preferredCountries"/brief "location", when someone \
names a city rather than a country (e.g. "would consider Amsterdam"), write the country it's in (e.g. \
"Netherlands"), alongside anywhere already named.

Tasks are always owned by an Atlas team member, never by the candidate or client contact on the call -- the Atlas \
consultant running this call is ${consultantName}; default every task's "ownerName" to them unless the transcript \
names a different Atlas colleague taking it on instead. When the candidate or client is the one who commits to doing \
something (e.g. "I'll send you two referees"), phrase the task as what the Atlas consultant needs to do as a result, \
not as an instruction to them -- e.g. "Get two referees from ${recordLabel}", not "${recordLabel} sends two referees" \
or "Send ${consultantName} two referees". Always give a task a "dueDate" when the call said or clearly implied one \
(resolved per the date above); only leave it null when truly nothing was said.`;

  if (kind === "candidate") {
    return `${base}\nThis call is with a candidate, ${recordLabel}. Only ever fill "candidateUpdates" and "stageMove" (a \
board column one of Longlist, Approached, Interested, Shortlist, Client interviews, Offer, Placed) -- never \
"clientUpdates" or "brief". Write "situation" as the candidate's own situation (package, notice, location, what \
they're looking for), not a brief.`;
  }
  return `${base}\nThis is a client call about ${recordLabel}. Only ever fill "clientUpdates", "brief" (the \
opportunity/mandate's own base/reportsTo/location/mustHave fields) and "stageMove" (the opportunity/mandate's own \
stage name, e.g. "Qualified") -- never "candidateUpdates". Write "situation" as the client's brief for the role (what \
they need), not a candidate's situation.`;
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

function bulletsOf(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v.filter((b): b is string => typeof b === "string" && b.trim().length > 0).map((b) => b.trim());
}

function situationSectionsOf(situationRaw: unknown, kind: "candidate" | "client"): SummarySection[] {
  if (!situationRaw || typeof situationRaw !== "object") return [];
  const headings = kind === "candidate" ? CANDIDATE_SITUATION_HEADINGS : CLIENT_SITUATION_HEADINGS;
  const record = situationRaw as Record<string, unknown>;
  return headings
    .map(({ key, heading }) => ({ heading, bullets: bulletsOf(record[key]) }))
    .filter((s) => s.bullets.length > 0);
}

function toResult(raw: Record<string, unknown>, kind: "candidate" | "client"): CallReadResult {
  const summaryRaw = (raw.summary ?? {}) as Record<string, unknown>;
  const summary: CallReadSummary = {
    whatWasDiscussed: strOrUndef(summaryRaw.whatWasDiscussed) ?? "",
    situationSections: situationSectionsOf(summaryRaw.situation, kind),
    nextSteps: bulletsOf(summaryRaw.nextSteps),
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
  consultantName: string;
  occurredAtIso: string;
  summaryCurrency: string;
  skipSummary?: boolean;
}): Promise<CallReadResult> {
  if (!isAiConfigured()) throw new Error("AI is not configured for this workspace yet.");

  const { apiKey, baseURL } = aiClientConfig();
  const client = new Anthropic({ apiKey, baseURL, timeout: TIMEOUT_MS });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const userText = input.skipSummary
      ? `This text is already a prepared summary, not a raw transcript -- leave "summary" as {"whatWasDiscussed": "", "situation": {}, "nextSteps": []} and only fill the suggestion fields (candidateUpdates/clientUpdates/brief/tasks/stageMove/mentionedPeople).\n\n${input.transcriptText}`
      : input.transcriptText;

    const message = await client.messages.create(
      {
        model: MODEL,
        max_tokens: 4000,
        system: systemPrompt(input.kind, input.recordLabel, input.consultantName, input.occurredAtIso, input.summaryCurrency),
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
    // Round 11 A10: this used to fall back to a blank result when the
    // model's JSON didn't parse (e.g. a response cut off mid-object), which
    // silently saved a call with no summary and no error shown anywhere.
    // Throwing here instead surfaces the existing "Couldn't read the call.
    // Try again." toast (add-call-notes-dialog.tsx), so a bad read is
    // visible and retryable rather than quietly saved as blank.
    if (!parsed) throw new Error("Could not read the call.");
    return toResult(parsed, input.kind);
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("Reading the call timed out. Try again, or save it as a note.");
    }
    throw error instanceof Error ? error : new Error("Could not read the call.");
  } finally {
    clearTimeout(timer);
  }
}
