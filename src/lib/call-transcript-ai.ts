import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { isAiConfigured, aiClientConfig, logAiUsage } from "@/lib/ai-config";
import { formatMoney } from "@/lib/utils";
import { CANDIDATE_SITUATION_HEADINGS, CLIENT_SITUATION_HEADINGS } from "@/lib/call-summary-headings";
import type { CandidateExtractedFields } from "@/lib/call-notes-suggestions";
import type { ClientExtractedFields, ExtractedTask, ExtractedCriterion } from "@/lib/call-notes-suggestions";
import type { MandateBriefJson } from "@/lib/mandate-brief";
import type { CriterionPriority } from "@prisma/client";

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
/**
 * Round 11 Pack C (C7 item 3): the whole transcript is always read now --
 * nothing is cut. A transcript at or under this many words still goes to
 * the model in one call (comfortably within its context window alongside
 * the system prompt, with headroom for a 4000-token response); a longer one
 * is split on speaker-turn boundaries into parts of up to this many words
 * each, read one at a time, then combined into one final summary -- see
 * `chunkTranscript`/`combinePartResults` below.
 */
const CHUNK_WORD_LIMIT = 60_000;

function wordCountOf(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

/** A new turn starts at a line like "Grace:" or "Grace Ferreira:" -- the same shape call-transcript-text.ts's looksLikePreparedSummary already checks for, just anchored to a line start so it can split on it cleanly. */
const TURN_START_RE = /^[A-Z][\w.' -]{0,40}:\s+\S/;

function splitIntoTurns(text: string): string[] {
  const lines = text.split(/\r?\n/);
  const turns: string[] = [];
  let current: string[] = [];
  for (const line of lines) {
    if (TURN_START_RE.test(line.trim()) && current.length > 0) {
      turns.push(current.join("\n"));
      current = [line];
    } else {
      current.push(line);
    }
  }
  if (current.length > 0) turns.push(current.join("\n"));
  return turns;
}

/** Never splits a speaker turn across two chunks -- a turn longer than the whole limit on its own still goes in a chunk by itself rather than being cut mid-turn. */
function chunkTranscript(text: string, wordLimit: number): string[] {
  if (wordCountOf(text) <= wordLimit) return [text];

  const turns = splitIntoTurns(text);
  const chunks: string[] = [];
  let current: string[] = [];
  let currentWords = 0;
  for (const turn of turns) {
    const turnWords = wordCountOf(turn);
    if (currentWords > 0 && currentWords + turnWords > wordLimit) {
      chunks.push(current.join("\n"));
      current = [];
      currentWords = 0;
    }
    current.push(turn);
    currentWords += turnWords;
  }
  if (current.length > 0) chunks.push(current.join("\n"));
  return chunks.length > 0 ? chunks : [text];
}

export type SummarySection = { heading: string; bullets: string[] };
export type CallReadSummary = { whatWasDiscussed: string; situationSections: SummarySection[]; nextSteps: string[] };

/** Round 11 Pack C (C9): one mandate criterion's score from a single candidate call. */
export type CriterionScoreResult = { criterionId: string; score: number; evidence: string };

/**
 * Pack C review round 3 (item F): a mandate criterion to score the candidate
 * against, with the candidate's existing score/evidence on it (if any) --
 * so a follow-up call builds on the earlier assessment instead of scoring
 * from this call alone.
 */
export type ScoringCriterionInput = { id: string; title: string; description: string; priority: string; existingScore?: number; existingEvidence?: string };

export type CallReadResult = {
  summary: CallReadSummary;
  candidateUpdates: CandidateExtractedFields | null;
  clientUpdates: ClientExtractedFields | null;
  tasks: ExtractedTask[];
  stageMove: string | null;
  /** Names/emails the AI noticed as being on the call -- used by the batch page to auto-match "who was the call with". */
  mentionedPeople: { name: string; email: string | null }[];
  /** Round 11 Pack C (C9): only populated when `scoringCriteria` was passed in -- one entry per criterion id given. */
  criteriaScores: CriterionScoreResult[];
  /** Round 11 Pack C (C9): a second, dedicated model call once every chunk's criteriaScores are merged -- see `scoreOverall` below. */
  overallScore: number | null;
  overallEvidence: string | null;
};

function todayLine(occurredAtIso: string): string {
  const d = new Date(occurredAtIso);
  const weekday = d.toLocaleDateString("en-GB", { weekday: "long", timeZone: "Europe/London" });
  const dateStr = d.toLocaleDateString("en-CA", { timeZone: "Europe/London" }); // yyyy-mm-dd
  return `This call happened on ${weekday}, ${dateStr} -- treat that as "today" for resolving any relative date mentioned on the call (e.g. "by Friday", "next Thursday", "in two weeks") to an exact ISO date on or after it.`;
}

function systemPrompt(
  kind: "candidate" | "client",
  recordLabel: string,
  consultantName: string,
  occurredAtIso: string,
  summaryCurrency: string,
  existingCriteria?: { title: string; description: string; priority: string }[],
  /** Round 11 Pack C (C9): a candidate call on a mandate -- scores this candidate against each of these, by id. */
  scoringCriteria?: ScoringCriterionInput[],
  /** Pack C review round 2 (item C): a follow-up client call refines the mandate's existing brief rather than replacing it. */
  existingBrief?: MandateBriefJson,
): string {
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
"Adam to send the Bracken brief, Fri 5th Dec")
  },
  "candidateUpdates": { "notice": string, "base": string, "bonus": string, "equity": string, "preferredCountries": string } or null,
  "clientUpdates": { "estimatedFee": string, "chance": string, "expectedClose": string } or null,
  "brief": { "roleSummary": string, "businessContext": string, "requiredExperience": string, "preferredExperience": string, \
"minBaseAmount": number, "maxBaseAmount": number, "baseCurrency": string, "bonusInformation": string, "equityInformation": string, \
"reportsTo": string, "city": string, "countryCode": string, "workArrangement": "ON_SITE" or "HYBRID" or "REMOTE" or "FLEXIBLE" } or null,
  "criteria": [ { "title": string, "description": string, "priority": "ESSENTIAL" or "IMPORTANT" or "USEFUL" } ],
  "tasks": [ { "title": string, "ownerName": string, "dueDate": string or null (ISO yyyy-mm-dd) } ],
  "stageMove": string or null,
  "mentionedPeople": [ { "name": string, "email": string or null } ]
}
The "situation" keys available for this call are: ${situationDescription}. Use only those keys.

${todayLine(occurredAtIso)}

Money, as recruiters say it on a call: expand shorthand to the full number before writing "base"/"estimatedFee"/ \
"minBaseAmount"/"maxBaseAmount" -- "150 base" means a base salary of 150000, "95k" means 95000. Write bonus/chance/ \
probability as a bare percentage number -- "bonus up to 40 percent" means 40. Never write commas, currency symbols, \
or the word "thousand" in these numeric fields, and never invent a value that wasn't said -- just digits; \
"candidateUpdates"/"clientUpdates"/"brief" (its "minBaseAmount"/"maxBaseAmount" only -- "bonusInformation"/ \
"equityInformation" are free text, e.g. "Up to 40% bonus, plus sweet equity in the management plan") are the only \
fields that stay bare digits like this. Anywhere else an amount is mentioned -- a "summary.situation" or \
"summary.nextSteps" bullet -- write it formatted the way a person reads it out loud, in this currency: \
${summaryCurrency}. For example, a hundred and fifty thousand is written "${formatMoney(150000, summaryCurrency)}", \
directly in front of what it's for (e.g. "Base ${formatMoney(150000, summaryCurrency)}") -- never a bare number, and \
never a word like "of" between the label and the figure. For "preferredCountries"/brief "city", when someone names \
a city rather than a country (e.g. "would consider Amsterdam"), still write the city in "city" and the country it's \
in as "countryCode" (ISO 2-letter, e.g. "NL").

Tasks are always owned by an Atlas team member, never by the candidate or client contact on the call -- the Atlas \
consultant running this call is ${consultantName}; default every task's "ownerName" to them unless the transcript \
names a different Atlas colleague taking it on instead. When the candidate or client is the one who commits to doing \
something (e.g. "I'll send you two referees"), phrase the task as what the Atlas consultant needs to do as a result, \
not as an instruction to them -- e.g. "Get two referees from ${recordLabel}", not "${recordLabel} sends two referees" \
or "Send ${consultantName} two referees". Always give a task a "dueDate" when the call said or clearly implied one \
(resolved per the date above); only leave it null when truly nothing was said.

Whenever you write a date out as words -- in a "nextSteps" bullet, a "situation" bullet, or anywhere else in this \
output -- always write it ordinal, the way the rest of Atlas does: "Mon 14th Dec", "Fri 8th Jan", never "Mon 14 Dec" \
or "Fri 8 Jan".`;

  if (kind === "candidate") {
    const hasExistingScores = Boolean(scoringCriteria?.some((c) => c.existingScore != null));
    const scoringBlock =
      scoringCriteria && scoringCriteria.length > 0
        ? `\n\nThis candidate is also being assessed against ${recordLabel}'s mandate. Score the candidate against \
each of these criteria:\n${scoringCriteria
            .map(
              (c, i) =>
                `${i + 1}. id "${c.id}": ${c.title} (${c.priority}) -- ${c.description}${
                  c.existingScore != null ? `\n   Already scored ${c.existingScore}/10 from an earlier call: ${c.existingEvidence}` : ""
                }`,
            )
            .join("\n")}\n\n\
Also return a top-level "criteriaScores" array, one entry per criterion id above (never fewer, never a different \
id): { "criterionId": the exact id given, "score": a whole number 1 to 10, "evidence": a paragraph of 3 to 5 \
sentences -- what the candidate said, specific facts (numbers, companies, years), how it compares to the \
criterion's description, and any gap }.${
            hasExistingScores
              ? ` This is a follow-up call -- some criteria above already have a score and evidence from an earlier \
call. For each of those, build on that earlier assessment: if this call adds anything new about it, write one \
updated paragraph combining the earlier evidence with what's new, and a score reflecting all of it; if this call \
did not touch it at all, return that criterion's existing score and evidence again, unchanged, word for word -- \
never mark it "not covered" or lower its score just because this particular call didn't mention it. Score a \
criterion with no earlier score from what is known so far, the same as a first call.`
              : ` If this call did not cover a criterion, say so plainly in "evidence" and score only on what is \
known -- never invent experience to fill a gap.`
          }`
        : "";
    return `${base}\nThis call is with a candidate, ${recordLabel}. Only ever fill "candidateUpdates" and "stageMove" (a \
board column one of Longlist, Approached, Interested, Shortlist, Interviews, Offer, Placed) -- never \
"clientUpdates" or "brief". Write "situation" as the candidate's own situation (package, notice, location, what \
they're looking for), not a brief.${scoringBlock}`;
  }
  const existingCriteriaNote =
    existingCriteria && existingCriteria.length > 0
      ? `\n\nThis mandate already has these assessment criteria:\n${existingCriteria.map((c, i) => `${i + 1}. ${c.title} (${c.priority}): ${c.description}`).join("\n")}\nThis call refines them \
rather than starting over -- return each one again in "criteria", word it better if this call adds detail, and add any \
new ones this call raises; never drop one that isn't mentioned again, and never return two for the same thing.`
      : "";

  const existingBriefProseKeys: (keyof MandateBriefJson)[] = ["roleSummary", "businessContext", "requiredExperience", "preferredExperience", "bonusInformation", "equityInformation"];
  const existingBriefEntries = existingBrief ? existingBriefProseKeys.filter((k) => existingBrief[k]) : [];
  const existingBriefNote =
    existingBriefEntries.length > 0
      ? `\n\nThis mandate's brief already reads:\n${existingBriefEntries.map((k) => `"${k}": ${existingBrief![k]}`).join("\n")}\nThis call refines that brief, it does not replace it \
-- for each of these fields, return the FULL updated text: keep everything still true, merge in whatever this call \
adds, and correct anything this call says has changed. Never return just the new facts on their own. Leave a field \
out of "brief" entirely only when this call said nothing that changes it.`
      : "";

  return `${base}\nThis is a client call about ${recordLabel}. Only ever fill "clientUpdates", "brief", "criteria" and \
"stageMove" (the opportunity/mandate's own stage name, e.g. "Qualified") -- never "candidateUpdates". Write "situation" \
as the client's brief for the role (what they need), not a candidate's situation.

"brief" fields: only write a field the call actually discussed -- leave it out entirely rather than guessing or \
inventing a figure. "roleSummary" (2-3 sentences on the role itself and why it's open), "businessContext" (2-3 \
sentences: what the company is, its owner, its size, why this search now), "requiredExperience" (must-haves, one per \
line), "preferredExperience" (nice-to-haves, one per line).

"criteria": when the call discusses what the client actually needs in a candidate, return 4 to 7 criteria -- what \
really matters to this client, not a generic list. Each "title" is under 12 words, written as what the candidate has \
done or is (e.g. "Led an exit or sale process as FD or CFO", not "Exit experience"). Each "priority" reflects how \
strongly the client spoke about it (ESSENTIAL: a dealbreaker; IMPORTANT: wanted, not a dealbreaker; USEFUL: a plus). \
Each "description" is 2-4 sentences of what good looks like in the client's own words and detail -- numbers, scale, \
situations, what would not be good enough -- detailed enough that a later candidate call can be judged against it. \
If the call is a catch-up that never actually discusses the role, leave "brief" null and "criteria" empty -- never \
invent either just because this is a client call.${existingCriteriaNote}${existingBriefNote}`;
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

function numOrUndef(v: unknown): number | undefined {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : undefined;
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
  const criteriaRaw = raw.criteria;
  const criteria: ExtractedCriterion[] = Array.isArray(criteriaRaw)
    ? criteriaRaw
        .filter((c): c is Record<string, unknown> => Boolean(c) && typeof c === "object")
        .map((c) => ({
          title: strOrUndef(c.title) ?? "",
          description: strOrUndef(c.description) ?? "",
          priority: (["ESSENTIAL", "IMPORTANT", "USEFUL"].includes(c.priority as string) ? c.priority : "IMPORTANT") as CriterionPriority,
        }))
        .filter((c) => c.title.length > 0)
    : [];
  const clientUpdates: ClientExtractedFields | null =
    clientRaw || briefRaw || criteria.length > 0
      ? {
          estimatedFee: strOrUndef(clientRaw?.estimatedFee),
          chance: strOrUndef(clientRaw?.chance),
          expectedClose: strOrUndef(clientRaw?.expectedClose),
          brief: briefRaw
            ? {
                roleSummary: strOrUndef(briefRaw.roleSummary),
                businessContext: strOrUndef(briefRaw.businessContext),
                requiredExperience: strOrUndef(briefRaw.requiredExperience),
                preferredExperience: strOrUndef(briefRaw.preferredExperience),
                minBaseAmount: numOrUndef(briefRaw.minBaseAmount),
                maxBaseAmount: numOrUndef(briefRaw.maxBaseAmount),
                baseCurrency: strOrUndef(briefRaw.baseCurrency),
                bonusInformation: strOrUndef(briefRaw.bonusInformation),
                equityInformation: strOrUndef(briefRaw.equityInformation),
                reportsTo: strOrUndef(briefRaw.reportsTo),
                city: strOrUndef(briefRaw.city),
                countryCode: strOrUndef(briefRaw.countryCode),
                workArrangement: strOrUndef(briefRaw.workArrangement) as MandateBriefJson["workArrangement"],
              }
            : undefined,
          criteria: criteria.length > 0 ? criteria : undefined,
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

  const criteriaScores: CriterionScoreResult[] = Array.isArray(raw.criteriaScores)
    ? raw.criteriaScores
        .filter((c): c is Record<string, unknown> => Boolean(c) && typeof c === "object")
        .map((c) => ({ criterionId: strOrUndef(c.criterionId) ?? "", score: clampScore(numOrUndef(c.score)), evidence: strOrUndef(c.evidence) ?? "" }))
        .filter((c) => c.criterionId.length > 0)
    : [];

  return {
    summary,
    candidateUpdates,
    clientUpdates,
    tasks,
    stageMove: strOrUndef(raw.stageMove) ?? null,
    mentionedPeople,
    criteriaScores,
    overallScore: null,
    overallEvidence: null,
  };
}

function clampScore(n: number | undefined): number {
  const v = n ?? 5;
  return Math.min(10, Math.max(1, Math.round(v)));
}

/** One timed, logged, parsed model call -- shared by the single-pass path, each chunk of a multi-part read, and the final combine step below. */
async function callModel(client: Anthropic, systemText: string, userText: string): Promise<Record<string, unknown>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const message = await client.messages.create(
      { model: MODEL, max_tokens: 4000, system: systemText, messages: [{ role: "user", content: userText }] },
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
    if (!parsed) {
      console.error(`[call-transcript-ai] model response was not valid JSON (stop_reason=${message.stop_reason}):`, text.slice(0, 2000));
      throw new Error("Could not read the call.");
    }
    return parsed;
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      console.error("[call-transcript-ai] model call timed out");
      throw new Error("Reading the call timed out. Try again, or save it as a note.");
    }
    console.error("[call-transcript-ai] model call failed:", error);
    throw error instanceof Error ? error : new Error("Could not read the call.");
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Round 11 Pack C (C7 item 3): combines every chunk's own per-part read into
 * one final result. Tasks, mentioned people, the stage move and the
 * candidate/client field updates are merged in plain JS (nothing here needs
 * the model's judgement, and a later part's non-empty value for the same
 * field wins, since it's the more recent mention in the call). The prose
 * summary genuinely benefits from a model pass -- one final call combines
 * every part's "what was discussed"/situation bullets/next steps into one
 * coherent result, explicitly told never to drop a next step just because
 * it came from an earlier or later part.
 */
async function combinePartResults(client: Anthropic, parts: CallReadResult[], kind: "candidate" | "client"): Promise<CallReadResult> {
  const tasks = parts.flatMap((p) => p.tasks);

  const mentionedByName = new Map<string, { name: string; email: string | null }>();
  for (const p of parts) for (const m of p.mentionedPeople) if (!mentionedByName.has(m.name.toLowerCase())) mentionedByName.set(m.name.toLowerCase(), m);

  const stageMove = [...parts].reverse().find((p) => p.stageMove)?.stageMove ?? null;

  const candidateUpdates = parts.reduce<CandidateExtractedFields | null>((acc, p) => (p.candidateUpdates ? { ...acc, ...p.candidateUpdates } : acc), null);

  // Later parts refine earlier ones: a brief field mentioned again overwrites the earlier value, and a criterion
  // mentioned again (same title, case-insensitively) keeps its later, presumably more complete, description/priority --
  // never duplicated, matching the "a second brief call refines rather than duplicates" rule the save path also follows.
  const criteriaByTitle = new Map<string, ExtractedCriterion>();
  for (const p of parts) for (const c of p.clientUpdates?.criteria ?? []) criteriaByTitle.set(c.title.trim().toLowerCase(), c);
  const mergedCriteria = [...criteriaByTitle.values()];

  const clientUpdates = parts.reduce<ClientExtractedFields | null>(
    (acc, p) => (p.clientUpdates ? { ...acc, ...p.clientUpdates, brief: { ...acc?.brief, ...p.clientUpdates.brief }, criteria: mergedCriteria.length > 0 ? mergedCriteria : undefined } : acc),
    null,
  );

  // Round 11 Pack C (C9): same "later part refines/overwrites earlier" rule as the client criteria merge above --
  // a criterion scored again in a later part keeps that later, presumably more complete, score and evidence.
  const scoresByCriterionId = new Map<string, CriterionScoreResult>();
  for (const p of parts) for (const s of p.criteriaScores) scoresByCriterionId.set(s.criterionId, s);
  const criteriaScores = [...scoresByCriterionId.values()];

  const situationHeadings = kind === "candidate" ? CANDIDATE_SITUATION_HEADINGS : CLIENT_SITUATION_HEADINGS;
  const headingToKey = new Map<string, string>(situationHeadings.map((h) => [h.heading, h.key]));
  const situationKeys = situationHeadings.map((h) => `"${h.key}"`).join(", ");

  const partsForCombine = parts.map((p, i) => ({
    part: i + 1,
    whatWasDiscussed: p.summary.whatWasDiscussed,
    situation: Object.fromEntries(p.summary.situationSections.map((s) => [headingToKey.get(s.heading) ?? s.heading, s.bullets])),
    nextSteps: p.summary.nextSteps,
  }));

  const combineSystem = `You are given ${parts.length} partial summaries of ONE call, already read in sequential parts (part 1 happened first, part ${parts.length} last). Combine them into a single final summary for the whole call, in this exact JSON shape (no prose, no markdown fence):
{ "whatWasDiscussed": string (2-4 sentences covering the whole call, not just its end), "situation": { ${situationKeys}: string[] }, "nextSteps": string[] }
Keep every next step mentioned in ANY part -- never drop one because it came from an earlier or later part, and never invent one that isn't in any part. Merge bullets under the same heading rather than repeating a near-duplicate. Keep every date exactly as ordinal as it already is (e.g. "Fri 8th Jan") -- never flatten it to a non-ordinal form while merging.`;

  const combined = await callModel(client, combineSystem, JSON.stringify(partsForCombine));
  const summary: CallReadSummary = {
    whatWasDiscussed: strOrUndef(combined.whatWasDiscussed as string | undefined) ?? parts.map((p) => p.summary.whatWasDiscussed).filter(Boolean).join(" "),
    situationSections: situationSectionsOf(combined.situation, kind),
    nextSteps: bulletsOf(combined.nextSteps),
  };

  return { summary, candidateUpdates, clientUpdates, tasks, stageMove, mentionedPeople: [...mentionedByName.values()], criteriaScores, overallScore: null, overallEvidence: null };
}

/**
 * Round 11 Pack C (C9 item 2): a weighted average of the model's own
 * per-criterion scores (Essential 3, Important 2, Useful 1) -- Atlas works
 * this out and hands it to the model below only as a guide; the model's own
 * judgement of the overall score is what's actually shown.
 */
function weightedAverage(criteria: { id: string; priority: string }[], scores: CriterionScoreResult[]): number | null {
  const scoreById = new Map(scores.map((s) => [s.criterionId, s.score]));
  const weightOf = (p: string) => (p === "ESSENTIAL" ? 3 : p === "IMPORTANT" ? 2 : 1);
  let weightedSum = 0;
  let totalWeight = 0;
  for (const c of criteria) {
    const score = scoreById.get(c.id);
    if (score == null) continue;
    const w = weightOf(c.priority);
    weightedSum += score * w;
    totalWeight += w;
  }
  return totalWeight > 0 ? weightedSum / totalWeight : null;
}

/**
 * Round 11 Pack C (C9 item 2): a dedicated second model call for the
 * overall score and paragraph, run once per read (after chunking/combine,
 * if any) -- it sees the whole call's summary plus every criterion's own
 * score and evidence, and the weighted-average guide above, but decides the
 * real overall score itself.
 */
async function scoreOverall(
  client: Anthropic,
  recordLabel: string,
  summary: CallReadSummary,
  criteria: { id: string; title: string; description: string; priority: string }[],
  scores: CriterionScoreResult[],
  /** Pack C review round 3 (item F): the candidate's overall score/paragraph before this call, so a follow-up reflects all the evidence so far, not just this call. */
  existingOverall?: { score?: number; evidence?: string },
): Promise<{ overallScore: number; overallEvidence: string }> {
  const guide = weightedAverage(criteria, scores);
  const scoreById = new Map(scores.map((s) => [s.criterionId, s]));
  const criteriaForPrompt = criteria.map((c) => {
    const s = scoreById.get(c.id);
    return { title: c.title, priority: c.priority, score: s?.score ?? null, evidence: s?.evidence ?? "Not covered on this call." };
  });
  const hasExistingOverall = existingOverall?.score != null;

  const sys = `You are given one call's summary and, for a candidate being assessed against ${recordLabel}'s mandate, \
a score and evidence paragraph already worked out for each of the mandate's criteria${hasExistingOverall ? " (each already combining every call so far, this one included)" : ""}. \
Give an overall score and paragraph for this candidate, in this exact JSON shape (no prose, no markdown fence):
{ "overallScore": a whole number 1 to 10, "overallEvidence": a paragraph of 4 to 6 sentences, never 7 or more -- a \
judgement on this candidate, written for the consultant and the client to read, covering overall fit, the strongest \
points, the main gap, and what to test next }
Essential criteria weigh most in your own judgement of the real overall score, which you decide from everything \
said across every call so far (the criteria scores below already reflect that), not from this call alone -- the \
number below is an internal guide for you only, never the answer itself: ${guide != null ? guide.toFixed(1) : "not available"}. \
Never mention this guide number, "weighted average", any weighting or scoring method, or how the score was worked \
out anywhere in "overallEvidence" -- it must read as a plain judgement on the candidate, with no trace of the maths \
behind the number (so never a phrase like "held below" that implies one score capped another).${
    hasExistingOverall
      ? ` This candidate was previously given an overall score of ${existingOverall!.score}/10: "${existingOverall!.evidence}". Write the updated \
version of that judgement, not a fresh one from this call alone -- keep what's still true, fold in anything this call changes.`
      : ""
  }`;

  const raw = await callModel(client, sys, JSON.stringify({ whatWasDiscussed: summary.whatWasDiscussed, criteria: criteriaForPrompt }));
  return { overallScore: clampScore(numOrUndef(raw.overallScore)), overallEvidence: strOrUndef(raw.overallEvidence) ?? "" };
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
 *
 * Round 11 Pack C (C7 item 3): the whole transcript is read now, however
 * long -- see `chunkTranscript`/`combinePartResults` above for how a
 * transcript too long for one call is split and reassembled.
 */
export async function readCallTranscript(input: {
  transcriptText: string;
  kind: "candidate" | "client";
  recordLabel: string;
  consultantName: string;
  occurredAtIso: string;
  summaryCurrency: string;
  skipSummary?: boolean;
  /** Round 11 Pack C (C8): a mandate's existing criteria, so a second brief call refines rather than duplicates them. */
  existingCriteria?: { title: string; description: string; priority: string }[];
  /** Round 11 Pack C (C9): a candidate call on a mandate -- scores this candidate against each of these, by id. */
  scoringCriteria?: ScoringCriterionInput[];
  /** Pack C review round 2 (item C): the mandate's current brief text, so a follow-up client call refines it rather than replacing it. */
  existingBrief?: MandateBriefJson;
  /** Pack C review round 3 (item F): the candidate's overall score/paragraph before this call. */
  existingOverallScore?: number;
  existingOverallEvidence?: string;
}): Promise<CallReadResult> {
  if (!isAiConfigured()) throw new Error("AI is not configured for this workspace yet.");

  const { apiKey, baseURL } = aiClientConfig();
  const client = new Anthropic({ apiKey, baseURL, timeout: TIMEOUT_MS });

  const sys = systemPrompt(input.kind, input.recordLabel, input.consultantName, input.occurredAtIso, input.summaryCurrency, input.existingCriteria, input.scoringCriteria, input.existingBrief);

  // A prepared summary (looksLikePreparedSummary) is always short -- the chunking below only ever applies to a genuine transcript.
  const chunks = input.skipSummary ? [input.transcriptText] : chunkTranscript(input.transcriptText, CHUNK_WORD_LIMIT);

  let result: CallReadResult;
  if (chunks.length <= 1) {
    // Pack C review round 2 (item A): this used to tell the model to leave
    // "summary" blank whenever the pasted text looked like a prepared
    // summary rather than a transcript, and the caller then substituted the
    // raw pasted text in as "whatWasDiscussed" -- harmless for a genuinely
    // short prepared summary, but the same misclassification that produced
    // the original Meritas bug (C7) recurs on a real transcript the simple
    // speaker-turn regex doesn't recognise, and that raw text then shows as
    // the summary. Always ask for a real "whatWasDiscussed" instead -- the
    // model still gets told what kind of text this is, but it writes a
    // proper 2-4 sentence summary of it either way, never leaves it blank.
    const userText = input.skipSummary
      ? `This text may already read like a prepared summary rather than a raw call transcript -- still write it up properly as "summary" the same as any other call, and fill every other field (candidateUpdates/clientUpdates/brief/tasks/stageMove/mentionedPeople).\n\n${input.transcriptText}`
      : input.transcriptText;
    const parsed = await callModel(client, sys, userText);
    result = toResult(parsed, input.kind);
  } else {
    const partResults: CallReadResult[] = [];
    for (let i = 0; i < chunks.length; i++) {
      const partNote = `This is part ${i + 1} of ${chunks.length} of one long call transcript, split only because of its length -- it is NOT the whole call by itself. Extract only what is actually said in THIS part; leave a field null, empty or [] when nothing in this part covers it, rather than guessing from context you don't have.`;
      const parsed = await callModel(client, `${sys}\n\n${partNote}`, chunks[i]!);
      partResults.push(toResult(parsed, input.kind));
    }
    result = await combinePartResults(client, partResults, input.kind);
  }

  // Round 11 Pack C (C9 item 2): once every chunk's criteriaScores are merged into one set, a dedicated final
  // call works out the overall score and paragraph -- same shape whether the transcript needed chunking or not.
  if (input.scoringCriteria && input.scoringCriteria.length > 0 && result.criteriaScores.length > 0) {
    const overall = await scoreOverall(client, input.recordLabel, result.summary, input.scoringCriteria, result.criteriaScores, {
      score: input.existingOverallScore,
      evidence: input.existingOverallEvidence,
    });
    result = { ...result, ...overall };
  }

  return result;
}
