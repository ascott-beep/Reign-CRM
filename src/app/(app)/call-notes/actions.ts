"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUser, canMutate, PermissionError } from "@/lib/permissions";
import { isAiConfigured } from "@/lib/ai-config";
import { readCallTranscript, type CallReadSummary } from "@/lib/call-transcript-ai";
import { extractTextFromFile, looksLikePreparedSummary, TranscriptExtractionError } from "@/lib/call-transcript-text";
import {
  buildCandidateUpdateSuggestions,
  buildOpportunityUpdateSuggestions,
  buildBriefSuggestions,
  buildTaskSuggestions,
  buildCandidateProcessStageSuggestion,
  buildOpportunityStageSuggestion,
  buildMandateStageSuggestion,
  matchUserByName,
  type SuggestionRow,
  type ExtractedCriterion,
} from "@/lib/call-notes-suggestions";
import type { MandateBriefJson } from "@/lib/mandate-brief";
import type { CriterionPriority } from "@prisma/client";
import { saveCallAndApply, undoCallSave, type RecordContext, type ApplyRow, type UndoPlan } from "./apply";
import { buildCallDisplayMeta, callReviewVariant, type CallReviewVariant } from "./call-review-meta";

export type RecordContextInput = RecordContext;

export async function extractTranscriptTextAction(formData: FormData): Promise<{ text: string } | { error: string }> {
  await requireUser();
  const file = formData.get("file");
  if (!(file instanceof File)) return { error: "No file." };
  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const text = await extractTextFromFile({ buffer, mimeType: file.type, filename: file.name });
    if (!text.trim()) return { error: `"${file.name}" doesn't seem to have any text in it.` };
    return { text };
  } catch (e) {
    if (e instanceof TranscriptExtractionError) return { error: e.message };
    return { error: "Could not read that file." };
  }
}

type SaveInput = {
  withPersonIds: string[];
  occurredAt: string;
  transcriptText: string;
  recordContext: RecordContextInput;
};

/** Brief item 1: without an AI key (or when the user just clicks "Save as a note only"), straight to a plain CALL activity -- no AI reading, no review page. */
export async function saveCallWithoutAiAction(input: SaveInput): Promise<{ activityId: string; undo: UndoPlan }> {
  const user = await requireUser();
  if (!canMutate(user.role)) throw new PermissionError();
  if (!input.transcriptText.trim() && input.withPersonIds.length === 0) throw new Error("Add some notes or at least one person first.");

  const { activityId, undo } = await saveCallAndApply({
    user,
    withPersonIds: input.withPersonIds,
    occurredAt: new Date(input.occurredAt),
    transcriptText: input.transcriptText,
    recordContext: input.recordContext,
    summaryForActivity: input.transcriptText,
    rows: [],
  });

  revalidateForContext(input.recordContext, input.withPersonIds);
  return { activityId, undo };
}

async function candidateNow(personId: string) {
  const profile = await prisma.candidateProfile.findUnique({ where: { personId } });
  return {
    noticePeriodValue: profile?.noticePeriodValue ?? null,
    noticePeriodUnit: profile?.noticePeriodUnit ?? null,
    currentBaseAmount: profile?.currentBaseAmount ?? null,
    currentBaseCurrency: profile?.currentBaseCurrency ?? null,
    currentBonusPercentage: profile?.currentBonusPercentage ?? null,
    equityType: profile?.equityType ?? null,
    preferredCountries: profile?.preferredCountries ?? [],
  };
}

async function activeCandidateProcessFor(personId: string, preferMandateId?: string | null) {
  const processes = await prisma.candidateProcess.findMany({
    where: { candidatePersonId: personId, stage: { notIn: ["REJECTED", "WITHDRAWN", "PLACED"] } },
    include: { mandate: { include: { hiringOrganization: true } } },
    orderBy: { stageEnteredAt: "desc" },
  });
  if (processes.length === 0) return null;
  const preferred = preferMandateId ? processes.find((p) => p.mandateId === preferMandateId) : null;
  const p = preferred ?? processes[0]!;
  return { id: p.id, stage: p.stage, mandateTitle: p.mandate.title, orgName: p.mandate.hiringOrganization.name };
}

/**
 * Round 11 Pack C (C9): a call on a mandate with a candidate (not a client
 * contact) in "Who was on the call" is a candidate call to be scored
 * against that mandate's criteria, not a client brief call -- decided the
 * same way callReviewVariant() tells the two apart elsewhere.
 */
async function candidateMandateContext(mandateId: string, recordContext: RecordContext, firstWithPersonId: string | null) {
  const mandate = await prisma.mandate.findUniqueOrThrow({
    where: { id: mandateId },
    include: { criteria: { orderBy: { position: "asc" } } },
  });
  const personId = recordContext.personId ?? firstWithPersonId;
  const person = personId ? await prisma.person.findUnique({ where: { id: personId } }) : null;
  return {
    kind: "candidate" as const,
    personId,
    recordLabel: person ? `${person.firstName} ${person.lastName}` : "this candidate",
    mandateForScoring: mandate,
  };
}

/** Builds the {kind, recordLabel} + "now" values a draft's AI read and suggestion-building need, from the record context alone (never trusting client-supplied "now" values). */
async function resolveContext(recordContext: RecordContext, firstWithPersonId: string | null, isCandidateCall: boolean) {
  if (recordContext.mandateId && isCandidateCall) {
    return candidateMandateContext(recordContext.mandateId, recordContext, firstWithPersonId);
  }
  if (recordContext.opportunityId) {
    const opp = await prisma.opportunity.findUniqueOrThrow({ where: { id: recordContext.opportunityId }, include: { hiringOrganization: true } });
    return {
      kind: "client" as const,
      recordLabel: `${opp.potentialRoleTitle ?? opp.name} · ${opp.hiringOrganization.name}`,
      opportunityNow: opp,
    };
  }
  if (recordContext.mandateId) {
    const mandate = await prisma.mandate.findUniqueOrThrow({ where: { id: recordContext.mandateId }, include: { hiringOrganization: true } });
    return { kind: "client" as const, recordLabel: `${mandate.title} · ${mandate.hiringOrganization.name}`, mandateNow: mandate };
  }
  const personId = recordContext.personId ?? firstWithPersonId;
  if (personId) {
    const person = await prisma.person.findUnique({ where: { id: personId } });
    return { kind: "candidate" as const, personId, recordLabel: person ? `${person.firstName} ${person.lastName}` : "this candidate" };
  }
  return { kind: "candidate" as const, personId: null, recordLabel: "this call" };
}

/** Round 8 Part E "Reading" -- runs the one AI helper, builds every suggestion row, and stores it all as a CallNoteDraft for the Review page to open. */
export type ReadCallNotesResult = {
  draftId: string;
  recordLabel: string;
  metaLine: string;
  isClientCall: boolean;
  /** Round 11 Pack C (C8/C9): the mandate-client and mandate-candidate reviews build their own "With {person} · {date} · {role at org}" line from these instead of recordLabel/metaLine (see call-review-meta.ts). */
  withNames: string;
  dateTimeLabel: string;
  roleAtOrgLabel: string | null;
  reviewVariant: CallReviewVariant;
  summary: CallReadSummary & { raw?: boolean };
  transcriptText: string;
  rows: SuggestionRow[];
  /** Round 11 Pack C (C8): only set for reviewVariant "mandate-client" -- the dedicated brief+criteria review reads these directly instead of the generic rows list. */
  mandateBrief?: MandateBriefJson;
  mandateCriteria?: ExtractedCriterion[];
  existingMandateCriteria?: { id: string; title: string; description: string; priority: CriterionPriority }[];
  /** Round 11 Pack C (C9): only set for reviewVariant "mandate-candidate" -- the dedicated assessment review reads these directly instead of the generic rows list. */
  mandateTitle?: string;
  candidateProcessId?: string;
  criteriaForScoring?: { id: string; title: string; description: string; priority: CriterionPriority }[];
  criteriaScores?: { criterionId: string; score: number; evidence: string }[];
  overallScore?: number | null;
  overallEvidence?: string | null;
};

/** Round 11 Pack C (C7 item 2): returns everything the in-dialog review step needs directly, so it doesn't have to navigate to a page or make a second round trip to re-fetch the draft it just created. */
export async function readCallNotesAction(input: SaveInput): Promise<ReadCallNotesResult> {
  const user = await requireUser();
  if (!canMutate(user.role)) throw new PermissionError();
  if (!isAiConfigured()) throw new Error("AI is not configured for this workspace yet.");
  if (!input.transcriptText.trim()) throw new Error("Add a transcript or some notes first.");

  // Round 11 Pack C (C9): decided up front, the same way callReviewVariant()
  // tells a client call on a mandate from a candidate call on one -- needed
  // before the AI call itself so it knows whether to ask for scoring.
  const isCandidateCall = input.withPersonIds.length
    ? (await prisma.person.findMany({ where: { id: { in: input.withPersonIds } }, select: { personTypes: true } })).some((p) => p.personTypes.includes("CANDIDATE"))
    : false;

  const ctx = await resolveContext(input.recordContext, input.withPersonIds[0] ?? null, isCandidateCall);
  const skipSummary = looksLikePreparedSummary(input.transcriptText);
  const workspace = await prisma.workspace.findUniqueOrThrow({ where: { id: user.workspaceId }, select: { defaultCurrency: true } });

  // Round 8 fixes: the summary's own prose uses the same currency the
  // suggestion rows below will -- the field's own currency when it has one,
  // the workspace's only when it's empty -- fetched once here, before the AI
  // call, and reused for both rather than re-derived twice.
  // Round 11 Pack C review (item 1): a client call on a mandate has its own
  // currency too (fixed fee, else base salary) -- it must never fall through
  // to the workspace default just because it isn't an opportunity.
  const candidateProfileNow = ctx.kind === "candidate" && ctx.personId ? await candidateNow(ctx.personId) : null;
  const summaryCurrency =
    (ctx.kind === "candidate"
      ? candidateProfileNow?.currentBaseCurrency
      : "opportunityNow" in ctx
        ? ctx.opportunityNow?.estimatedFeeCurrency
        : "mandateNow" in ctx
          ? ctx.mandateNow?.fixedFeeCurrency ?? ctx.mandateNow?.baseCurrency
          : null) || workspace.defaultCurrency;

  // Round 11 Pack C (C8): fetched up front so the AI call itself can be told
  // about them (refine rather than duplicate), not just the review afterwards.
  // Round 11 Pack C (C9): not needed for a candidate call on a mandate -- that
  // reads the mandate's criteria for scoring instead, via `scoringCriteria` below.
  const existingMandateCriteria = input.recordContext.mandateId && !isCandidateCall
    ? await prisma.mandateCriterion.findMany({
        where: { mandateId: input.recordContext.mandateId },
        orderBy: { position: "asc" },
        select: { id: true, title: true, description: true, priority: true },
      })
    : undefined;

  // Round 11 Pack C (C9): the candidate's process on this mandate -- scores
  // are written against it on Save, and its id has to travel with the draft
  // the same way the record context's other ids do. Fetched up front now
  // (Pack C review round 3, item F) so its existing score/evidence can be
  // given to the AI: a follow-up call builds on the earlier assessment,
  // it never scores from this call alone.
  const candidateProcessForScoring =
    "mandateForScoring" in ctx && ctx.personId
      ? await prisma.candidateProcess.findUnique({
          where: { mandateId_candidatePersonId: { mandateId: ctx.mandateForScoring.id, candidatePersonId: ctx.personId } },
          include: { criterionScores: true },
        })
      : null;
  const candidateProcessIdForScoring = candidateProcessForScoring?.id;

  const scoringCriteria =
    "mandateForScoring" in ctx
      ? ctx.mandateForScoring.criteria.map((c) => {
          const existing = candidateProcessForScoring?.criterionScores.find((s) => s.criterionId === c.id);
          return { ...c, existingScore: existing?.score, existingEvidence: existing?.evidence };
        })
      : undefined;

  // Pack C review round 2 (item C): a follow-up client call on a mandate refines
  // the brief that's already there, it never starts from a blank page.
  const existingBrief: MandateBriefJson | undefined =
    "mandateNow" in ctx && ctx.mandateNow
      ? {
          roleSummary: ctx.mandateNow.roleSummary ?? undefined,
          businessContext: ctx.mandateNow.businessContext ?? undefined,
          requiredExperience: ctx.mandateNow.requiredExperience ?? undefined,
          preferredExperience: ctx.mandateNow.preferredExperience ?? undefined,
          bonusInformation: ctx.mandateNow.bonusInformation ?? undefined,
          equityInformation: ctx.mandateNow.equityInformation ?? undefined,
        }
      : undefined;

  const read = await readCallTranscript({
    transcriptText: input.transcriptText,
    kind: ctx.kind,
    recordLabel: ctx.recordLabel,
    consultantName: `${user.firstName} ${user.lastName}`,
    occurredAtIso: input.occurredAt,
    summaryCurrency,
    skipSummary,
    existingBrief,
    existingCriteria: existingMandateCriteria,
    scoringCriteria: scoringCriteria && scoringCriteria.length > 0 ? scoringCriteria : undefined,
    existingOverallScore: candidateProcessForScoring?.overallScore ?? undefined,
    existingOverallEvidence: candidateProcessForScoring?.assessmentSummary ?? undefined,
  });

  // Pack C review round 2 (item A): the model is always asked to write a
  // real "whatWasDiscussed" now (see readCallTranscript) -- never the raw
  // pasted text standing in for it, even when it looked like a prepared
  // summary rather than a transcript.
  const summary: CallReadSummary = read.summary;

  const rows: SuggestionRow[] = [];

  if (ctx.kind === "candidate" && candidateProfileNow && read.candidateUpdates) {
    rows.push(...buildCandidateUpdateSuggestions(candidateProfileNow, read.candidateUpdates, workspace.defaultCurrency));
  }
  if (ctx.kind === "client" && "opportunityNow" in ctx && ctx.opportunityNow && read.clientUpdates) {
    rows.push(...buildOpportunityUpdateSuggestions(ctx.opportunityNow, read.clientUpdates, workspace.defaultCurrency));
    rows.push(...buildBriefSuggestions(read.clientUpdates));
  }
  // Round 11 Pack C (C8): a mandate-client call's brief/criteria never go
  // through the generic rows list -- MandateBriefReview reads them straight
  // off `mandateBrief`/`mandateCriteria` below instead.

  const users = await prisma.user.findMany({ where: { workspaceId: user.workspaceId }, select: { id: true, firstName: true, lastName: true } });
  const tasks = read.tasks.map((t) => ({ ...t }));
  const taskRows = buildTaskSuggestions(tasks).map((r) => ({ ...r, meta: { ...r.meta, ownerUserId: matchUserByName(users, tasks[Number(r.id.split(":")[1])]?.ownerName) ?? user.id } }));
  rows.push(...taskRows);

  if (ctx.kind === "candidate" && ctx.personId) {
    const process = await activeCandidateProcessFor(ctx.personId, input.recordContext.mandateId ?? null);
    const stageRow = buildCandidateProcessStageSuggestion(process, read.stageMove);
    if (stageRow) rows.push(stageRow);
  } else if (ctx.kind === "client" && "opportunityNow" in ctx && ctx.opportunityNow) {
    const stageRow = buildOpportunityStageSuggestion(ctx.opportunityNow.stage, read.stageMove);
    if (stageRow) rows.push({ ...stageRow, label: ctx.recordLabel });
  } else if (ctx.kind === "client" && "mandateNow" in ctx && ctx.mandateNow) {
    const stageRow = buildMandateStageSuggestion(ctx.mandateNow.status, read.stageMove);
    if (stageRow) rows.push({ ...stageRow, label: ctx.recordLabel });
  }

  const draft = await prisma.callNoteDraft.create({
    data: {
      workspaceId: user.workspaceId,
      createdById: user.id,
      status: "READY",
      occurredAt: new Date(input.occurredAt),
      transcriptText: input.transcriptText,
      withPersonIds: input.withPersonIds,
      personId: input.recordContext.personId ?? (ctx.kind === "candidate" ? ctx.personId : null) ?? null,
      opportunityId: input.recordContext.opportunityId ?? null,
      mandateId: input.recordContext.mandateId ?? null,
      summaryJson: JSON.stringify(summary),
      suggestionsJson: JSON.stringify(rows),
      isPreparedSummary: skipSummary,
    },
  });

  const displayMeta = await buildCallDisplayMeta({ recordContext: input.recordContext, withPersonIds: input.withPersonIds, occurredAt: new Date(input.occurredAt) });
  const reviewVariant = callReviewVariant(input.recordContext, displayMeta.withPeopleTypes);

  return {
    draftId: draft.id,
    recordLabel: displayMeta.recordLabel,
    metaLine: displayMeta.metaLine,
    isClientCall: displayMeta.isClientCall,
    withNames: displayMeta.withNames,
    dateTimeLabel: displayMeta.dateTimeLabel,
    roleAtOrgLabel: displayMeta.roleAtOrgLabel,
    reviewVariant,
    summary,
    transcriptText: input.transcriptText,
    rows,
    mandateBrief: reviewVariant === "mandate-client" ? read.clientUpdates?.brief : undefined,
    mandateCriteria: reviewVariant === "mandate-client" ? read.clientUpdates?.criteria : undefined,
    existingMandateCriteria: reviewVariant === "mandate-client" ? existingMandateCriteria : undefined,
    mandateTitle: reviewVariant === "mandate-candidate" && "mandateForScoring" in ctx ? ctx.mandateForScoring.title : undefined,
    candidateProcessId: reviewVariant === "mandate-candidate" ? candidateProcessIdForScoring : undefined,
    criteriaForScoring: reviewVariant === "mandate-candidate" && "mandateForScoring" in ctx ? ctx.mandateForScoring.criteria : undefined,
    criteriaScores: reviewVariant === "mandate-candidate" ? read.criteriaScores : undefined,
    overallScore: reviewVariant === "mandate-candidate" ? read.overallScore : undefined,
    overallEvidence: reviewVariant === "mandate-candidate" ? read.overallEvidence : undefined,
  };
}

type SaveDraftInput = {
  draftId: string;
  summary: CallReadSummary;
  rows: { id: string; checked: boolean; newValue: string }[];
};

async function loadDraftOrThrow(draftId: string, workspaceId: string) {
  const draft = await prisma.callNoteDraft.findFirst({ where: { id: draftId, workspaceId } });
  if (!draft) throw new Error("This call note could not be found.");
  return draft;
}

/** Review page "Save" -- nothing is written until this runs. */
export async function saveCallDraftAction(input: SaveDraftInput): Promise<{ activityId: string; updatesCount: number; tasksCount: number; undo: UndoPlan }> {
  const user = await requireUser();
  if (!canMutate(user.role)) throw new PermissionError();

  const draft = await loadDraftOrThrow(input.draftId, user.workspaceId);
  if (draft.status === "SAVED") throw new Error("This call note has already been saved.");

  const storedRows = JSON.parse(draft.suggestionsJson || "[]") as SuggestionRow[];
  const checkedById = new Map(input.rows.filter((r) => r.checked).map((r) => [r.id, r.newValue]));
  const ticked: ApplyRow[] = storedRows.filter((r) => checkedById.has(r.id)).map((r) => ({ ...r, newValue: checkedById.get(r.id) ?? r.newValue }));

  const summaryJson = JSON.stringify({ ...input.summary, updatesCount: ticked.filter((r) => r.group === "update" || r.group === "brief").length, tasksCount: ticked.filter((r) => r.group === "task").length });

  const { activityId, updatesCount, tasksCount, undo } = await saveCallAndApply({
    user,
    withPersonIds: draft.withPersonIds,
    occurredAt: draft.occurredAt,
    transcriptText: draft.transcriptText,
    recordContext: { personId: draft.personId, opportunityId: draft.opportunityId, mandateId: draft.mandateId },
    summaryForActivity: summaryJson,
    rows: ticked,
  });

  await prisma.callNoteDraft.update({ where: { id: draft.id }, data: { status: "SAVED", savedActivityId: activityId } });

  revalidateForContext({ personId: draft.personId, opportunityId: draft.opportunityId, mandateId: draft.mandateId }, draft.withPersonIds);
  revalidatePath("/call-notes");
  return { activityId, updatesCount, tasksCount, undo };
}

export async function undoCallSaveAction(undo: UndoPlan): Promise<void> {
  const user = await requireUser();
  if (!canMutate(user.role)) throw new PermissionError();
  await undoCallSave(user, undo);
  revalidatePath("/call-notes");
}

/** Round 8 fixes: Review page "Cancel" -- nothing was written for this draft yet, so cancelling deletes it rather than leaving it sitting under Call notes forever. */
export async function cancelCallDraftAction(draftId: string): Promise<void> {
  const user = await requireUser();
  const draft = await prisma.callNoteDraft.findFirst({ where: { id: draftId, workspaceId: user.workspaceId } });
  if (!draft || draft.status === "SAVED") return;
  await prisma.callNoteDraft.delete({ where: { id: draftId } });
  revalidatePath("/call-notes");
}

function revalidateForContext(ctx: RecordContextInput, withPersonIds: string[]) {
  if (ctx.personId) revalidatePath(`/people/${ctx.personId}`);
  if (ctx.opportunityId) revalidatePath(`/opportunities/${ctx.opportunityId}`);
  if (ctx.mandateId) revalidatePath(`/mandates/${ctx.mandateId}`);
  for (const id of withPersonIds) revalidatePath(`/people/${id}`);
}
