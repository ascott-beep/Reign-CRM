"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUser, canMutate, PermissionError } from "@/lib/permissions";
import { writeAuditLog } from "@/lib/audit";
import { saveCallAndApply, type UndoPlan } from "./apply";
import type { CallReadSummary } from "@/lib/call-transcript-ai";
import type { CriterionPriority } from "@prisma/client";

export type MandateBriefFields = {
  roleSummary?: string;
  businessContext?: string;
  requiredExperience?: string;
  preferredExperience?: string;
  minBaseAmount?: number;
  maxBaseAmount?: number;
  baseCurrency?: string;
  bonusInformation?: string;
  equityInformation?: string;
  reportsTo?: string;
  city?: string;
  countryCode?: string;
  workArrangement?: string;
};

export type MandateCriterionInput = { id?: string; title: string; description: string; priority: CriterionPriority };

/**
 * Round 11 Pack C (C8 items 4-6): the mandate-dedicated review's own Save --
 * creates the call Activity exactly like every other call (via
 * saveCallAndApply, with an empty rows list since there's nothing generic to
 * apply here), then writes only the ticked brief fields straight onto the
 * mandate's own columns and only the ticked criteria as MandateCriterion
 * rows. An existing criterion is only ever updated by id, never deleted, so
 * a second brief call that refines the list can never silently drop one --
 * "never drop one silently" holds simply because this action never issues a
 * delete.
 *
 * Note: unlike the generic saveCallDraftAction, this has no Undo for the
 * mandate field/criteria writes (only the Activity itself is undoable, via
 * the returned UndoPlan) -- C8's brief does not ask for one, and reversing a
 * merge into the mandate's own live columns would need a full before-save
 * snapshot of the mandate row plus every criterion, which is out of scope.
 */
export async function saveMandateBriefReviewAction(input: {
  draftId: string;
  mandateId: string;
  summary: CallReadSummary;
  brief: MandateBriefFields;
  criteria: MandateCriterionInput[];
}): Promise<{ activityId: string; undo: UndoPlan }> {
  const user = await requireUser();
  if (!canMutate(user.role)) throw new PermissionError();

  const draft = await prisma.callNoteDraft.findFirst({ where: { id: input.draftId, workspaceId: user.workspaceId } });
  if (!draft) throw new Error("This call note could not be found.");
  if (draft.status === "SAVED") throw new Error("This call note has already been saved.");

  const summaryJson = JSON.stringify({ ...input.summary, updatesCount: Object.keys(input.brief).length, tasksCount: 0 });

  const { activityId, undo } = await saveCallAndApply({
    user,
    withPersonIds: draft.withPersonIds,
    occurredAt: draft.occurredAt,
    transcriptText: draft.transcriptText,
    recordContext: { mandateId: input.mandateId },
    summaryForActivity: summaryJson,
    rows: [],
  });

  const mandateUpdate: Record<string, unknown> = {};
  for (const key of [
    "roleSummary",
    "businessContext",
    "requiredExperience",
    "preferredExperience",
    "minBaseAmount",
    "maxBaseAmount",
    "baseCurrency",
    "bonusInformation",
    "equityInformation",
    "reportsTo",
    "city",
    "countryCode",
    "workArrangement",
  ] as const) {
    if (input.brief[key] !== undefined) mandateUpdate[key] = input.brief[key];
  }

  if (Object.keys(mandateUpdate).length > 0) {
    await prisma.mandate.update({ where: { id: input.mandateId }, data: mandateUpdate as never });
    await writeAuditLog({ workspaceId: user.workspaceId, actorId: user.id, entityType: "Mandate", entityId: input.mandateId, action: "UPDATE", changedFields: { brief: mandateUpdate, source: "from call" } });
  }

  if (input.criteria.length > 0) {
    const existingCount = await prisma.mandateCriterion.count({ where: { mandateId: input.mandateId } });
    let nextPosition = existingCount;
    await prisma.$transaction(
      input.criteria.map((c) =>
        c.id
          ? prisma.mandateCriterion.update({ where: { id: c.id }, data: { title: c.title, description: c.description, priority: c.priority } })
          : prisma.mandateCriterion.create({
              data: { mandateId: input.mandateId, title: c.title, description: c.description, priority: c.priority, position: nextPosition++ },
            }),
      ),
    );
    await writeAuditLog({ workspaceId: user.workspaceId, actorId: user.id, entityType: "Mandate", entityId: input.mandateId, action: "UPDATE", changedFields: { criteriaCount: input.criteria.length, source: "from call" } });
  }

  await prisma.callNoteDraft.update({ where: { id: draft.id }, data: { status: "SAVED", savedActivityId: activityId } });

  revalidatePath(`/mandates/${input.mandateId}`);
  revalidatePath("/call-notes");
  return { activityId, undo };
}

export type CriterionScoreInput = { criterionId: string; score: number; evidence: string };

/**
 * Round 11 Pack C (C9 items 6-7): the candidate-assessment review's own
 * Save -- creates the call Activity exactly like every other call (via
 * saveCallAndApply, rows: [] -- no generic candidate-profile/task suggestions
 * for this call kind, same simplification C8's mandate-dedicated review
 * already made), then writes every criterion's score and evidence to
 * CandidateCriterionScore (a later call's score replaces the earlier one's --
 * `@@unique([candidateProcessId, criterionId])` makes this an upsert -- while
 * the earlier call keeps its own copy in its own Activity summary) and sets
 * the candidate's process overallScore/assessmentSummary.
 *
 * The candidate process is re-derived server-side from the draft's own
 * personId/mandateId (never trusted from the client) -- same "never trust
 * client-supplied now values" rule the rest of this file follows.
 *
 * Like C8's mandate-dedicated save, this has no Undo for the score/process
 * writes (only the Activity itself is undoable) -- C9's brief does not ask
 * for one, and reversing a candidate's live assessment would need a full
 * before-save snapshot of every score row, which is out of scope.
 */
export async function saveCandidateAssessmentReviewAction(input: {
  draftId: string;
  mandateId: string;
  summary: CallReadSummary;
  criteriaScores: CriterionScoreInput[];
  overallScore: number;
  overallEvidence: string;
}): Promise<{ activityId: string; undo: UndoPlan }> {
  const user = await requireUser();
  if (!canMutate(user.role)) throw new PermissionError();

  const draft = await prisma.callNoteDraft.findFirst({ where: { id: input.draftId, workspaceId: user.workspaceId } });
  if (!draft) throw new Error("This call note could not be found.");
  if (draft.status === "SAVED") throw new Error("This call note has already been saved.");
  if (!draft.personId) throw new Error("This call has no candidate to score.");

  const process = await prisma.candidateProcess.findUnique({ where: { mandateId_candidatePersonId: { mandateId: input.mandateId, candidatePersonId: draft.personId } } });
  if (!process) throw new Error("This candidate is not on this mandate.");

  const summaryJson = JSON.stringify({ ...input.summary, updatesCount: input.criteriaScores.length, tasksCount: 0 });

  const { activityId, undo } = await saveCallAndApply({
    user,
    withPersonIds: draft.withPersonIds,
    occurredAt: draft.occurredAt,
    transcriptText: draft.transcriptText,
    recordContext: { personId: draft.personId, mandateId: input.mandateId },
    summaryForActivity: summaryJson,
    rows: [],
  });

  if (input.criteriaScores.length > 0) {
    await prisma.$transaction(
      input.criteriaScores.map((c) =>
        prisma.candidateCriterionScore.upsert({
          where: { candidateProcessId_criterionId: { candidateProcessId: process.id, criterionId: c.criterionId } },
          update: { score: c.score, evidence: c.evidence, sourceActivityId: activityId },
          create: { candidateProcessId: process.id, criterionId: c.criterionId, score: c.score, evidence: c.evidence, sourceActivityId: activityId },
        }),
      ),
    );
  }

  await prisma.candidateProcess.update({ where: { id: process.id }, data: { overallScore: input.overallScore, assessmentSummary: input.overallEvidence } });

  await writeAuditLog({
    workspaceId: user.workspaceId,
    actorId: user.id,
    entityType: "CandidateProcess",
    entityId: process.id,
    action: "UPDATE",
    changedFields: { overallScore: input.overallScore, criteriaScored: input.criteriaScores.length, source: "from call" },
  });

  await prisma.callNoteDraft.update({ where: { id: draft.id }, data: { status: "SAVED", savedActivityId: activityId } });

  revalidatePath(`/mandates/${input.mandateId}`);
  revalidatePath(`/people/${draft.personId}`);
  revalidatePath("/call-notes");
  return { activityId, undo };
}
