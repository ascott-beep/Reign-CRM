import "server-only";
import { prisma } from "@/lib/prisma";
import { generateStorageKey, storeFile, deleteFileFromStorage } from "@/lib/storage";
import { writeAuditLog } from "@/lib/audit";
import { applyCandidateUpdateRows, applyOpportunityUpdateRows, applyBriefAndCriteriaToOpportunity, type SuggestionRow } from "@/lib/call-notes-suggestions";
import type { SessionUser } from "@/lib/permissions";

export type ApplyRow = Pick<SuggestionRow, "id" | "group" | "label" | "oldValue" | "newValue" | "meta">;

export type RecordContext = { personId?: string | null; opportunityId?: string | null; mandateId?: string | null };

export type SaveCallInput = {
  user: SessionUser;
  withPersonIds: string[];
  occurredAt: Date;
  transcriptText: string;
  recordContext: RecordContext;
  /** Either the raw user text (no-AI path) or `JSON.stringify({whatWasDiscussed, theirSituationOrBrief, nextSteps, updatesCount, tasksCount})` (AI path). */
  summaryForActivity: string;
  /** Only the ticked rows -- the caller filters before calling this. */
  rows: ApplyRow[];
};

export type UndoPlan = {
  activityId: string;
  documentId: string | null;
  createdTaskIds: string[];
  candidateRevert?: { personId: string; rows: ApplyRow[] };
  opportunityRevert?: { opportunityId: string; rows: ApplyRow[] };
  briefRevert?: { opportunityId: string; previousBriefJson: string | null; createdCriterionIds: string[] };
  stageRevert?:
    | { type: "candidateProcess"; id: string; historyId?: never; fromStage: string }
    | { type: "opportunity"; id: string; historyId: string; fromStage: string }
    | { type: "mandate"; id: string; historyId: string; fromStatus: string };
};

/**
 * Round 8 Part E "Save" (shared by the no-AI "Save" button and the Review
 * page's "Save"): creates the transcript Document + one CALL Activity linked
 * to every "With" person and the opportunity/mandate, applies every ticked
 * suggestion, and writes one "from call" Audit log entry per applied
 * suggestion (brief, "record each one in Audit as 'from call'") -- same
 * wording convention as Part D's CV-details audit entries.
 */
export async function saveCallAndApply(input: SaveCallInput): Promise<{ activityId: string; updatesCount: number; tasksCount: number; undo: UndoPlan }> {
  const { user, withPersonIds, occurredAt, transcriptText, recordContext, summaryForActivity, rows } = input;

  let documentId: string | null = null;
  if (transcriptText.trim().length > 0) {
    const storageKey = generateStorageKey("transcript.txt");
    await storeFile(storageKey, Buffer.from(transcriptText, "utf-8"), "text/plain");
    const doc = await prisma.document.create({
      data: {
        workspaceId: user.workspaceId,
        originalFilename: "transcript.txt",
        displayName: "Transcript",
        mimeType: "text/plain",
        size: Buffer.byteLength(transcriptText, "utf-8"),
        storageKey,
        category: "CALL_TRANSCRIPT",
        uploadedById: user.id,
      },
    });
    documentId = doc.id;
  }

  const activity = await prisma.activity.create({
    data: {
      workspaceId: user.workspaceId,
      type: "CALL",
      occurredAt,
      summary: summaryForActivity,
      transcriptText: transcriptText || null,
      transcriptDocumentId: documentId,
      createdById: user.id,
      assignedOwnerId: user.id,
      people: withPersonIds.length > 0 ? { create: withPersonIds.map((personId) => ({ personId })) } : undefined,
      opportunities: recordContext.opportunityId ? { create: [{ opportunityId: recordContext.opportunityId }] } : undefined,
      mandates: recordContext.mandateId ? { create: [{ mandateId: recordContext.mandateId }] } : undefined,
    },
  });

  const undo: UndoPlan = { activityId: activity.id, documentId, createdTaskIds: [] };
  let updatesCount = 0;
  let tasksCount = 0;

  const candidateRows = rows.filter((r) => r.group === "update" && recordContext.personId);
  if (candidateRows.length > 0 && recordContext.personId) {
    await applyCandidateUpdateRows(recordContext.personId, candidateRows);
    undo.candidateRevert = { personId: recordContext.personId, rows: candidateRows.map((r) => ({ ...r, newValue: r.oldValue ?? "" })) };
    for (const r of candidateRows) {
      await writeAuditLog({ workspaceId: user.workspaceId, actorId: user.id, entityType: "Person", entityId: recordContext.personId, action: "UPDATE", changedFields: { [r.label]: { before: r.oldValue, after: r.newValue }, source: "from call" } });
    }
    updatesCount += candidateRows.length;
  }

  const opportunityUpdateRows = rows.filter((r) => r.group === "update" && recordContext.opportunityId);
  if (opportunityUpdateRows.length > 0 && recordContext.opportunityId) {
    await applyOpportunityUpdateRows(recordContext.opportunityId, opportunityUpdateRows);
    undo.opportunityRevert = { opportunityId: recordContext.opportunityId, rows: opportunityUpdateRows.map((r) => ({ ...r, newValue: r.oldValue ?? "" })) };
    for (const r of opportunityUpdateRows) {
      await writeAuditLog({ workspaceId: user.workspaceId, actorId: user.id, entityType: "Opportunity", entityId: recordContext.opportunityId, action: "UPDATE", changedFields: { [r.label]: { before: r.oldValue, after: r.newValue }, source: "from call" } });
    }
    updatesCount += opportunityUpdateRows.length;
  }

  // Round 11 Pack C (C8 item 7): brief/criterion rows only ever reach this
  // generic save path for an opportunity -- a mandate-client call goes
  // through its own MandateBriefReview save action instead (see
  // call-review-actions.ts), which writes directly onto the mandate's own
  // columns rather than this list-of-ticked-rows mechanism.
  const briefAndCriterionRows = rows.filter((r) => r.group === "brief" || r.group === "criterion");
  if (briefAndCriterionRows.length > 0 && recordContext.opportunityId) {
    const before = await prisma.opportunity.findUnique({ where: { id: recordContext.opportunityId }, select: { briefJson: true } });
    const existingCriterionIds = new Set((await prisma.mandateCriterion.findMany({ where: { opportunityId: recordContext.opportunityId }, select: { id: true } })).map((c) => c.id));
    await applyBriefAndCriteriaToOpportunity(recordContext.opportunityId, briefAndCriterionRows);
    const createdCriterionIds = (await prisma.mandateCriterion.findMany({ where: { opportunityId: recordContext.opportunityId }, select: { id: true } }))
      .map((c) => c.id)
      .filter((id) => !existingCriterionIds.has(id));
    undo.briefRevert = { opportunityId: recordContext.opportunityId, previousBriefJson: before?.briefJson ?? null, createdCriterionIds };
    await writeAuditLog({
      workspaceId: user.workspaceId,
      actorId: user.id,
      entityType: "Opportunity",
      entityId: recordContext.opportunityId,
      action: "UPDATE",
      changedFields: { brief: { before: null, after: briefAndCriterionRows.map((r) => `${r.label}: ${r.newValue}`).join("; ") }, source: "from call" },
    });
    updatesCount += briefAndCriterionRows.length;
  }

  const taskRows = rows.filter((r) => r.group === "task");
  for (const r of taskRows) {
    const meta = r.meta ?? {};
    const ownerUserId = typeof meta.ownerUserId === "string" ? meta.ownerUserId : user.id;
    const dueDate = typeof meta.dueDate === "string" ? new Date(meta.dueDate) : new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    const task = await prisma.task.create({
      data: {
        workspaceId: user.workspaceId,
        title: typeof meta.title === "string" ? meta.title : r.label,
        type: "FOLLOW_UP",
        status: "TODO",
        priority: "NORMAL",
        assignedUserId: ownerUserId,
        createdById: user.id,
        dueDate: Number.isNaN(dueDate.getTime()) ? new Date(Date.now() + 3 * 24 * 60 * 60 * 1000) : dueDate,
        people: recordContext.personId ? { create: [{ personId: recordContext.personId }] } : undefined,
        opportunities: recordContext.opportunityId ? { create: [{ opportunityId: recordContext.opportunityId }] } : undefined,
        mandates: recordContext.mandateId ? { create: [{ mandateId: recordContext.mandateId }] } : undefined,
      },
    });
    undo.createdTaskIds.push(task.id);
    await writeAuditLog({ workspaceId: user.workspaceId, actorId: user.id, entityType: "Task", entityId: task.id, action: "CREATE", changedFields: { title: task.title, source: "from call" } });
    tasksCount += 1;
  }

  const stageRow = rows.find((r) => r.group === "stage");
  if (stageRow) {
    const meta = stageRow.meta ?? {};
    if (meta.targetType === "candidateProcess" && typeof meta.candidateProcessId === "string" && typeof meta.toStage === "string") {
      const before = await prisma.candidateProcess.findUniqueOrThrow({ where: { id: meta.candidateProcessId }, select: { stage: true } });
      await prisma.candidateProcess.update({ where: { id: meta.candidateProcessId }, data: { stage: meta.toStage as never, stageEnteredAt: new Date() } });
      undo.stageRevert = { type: "candidateProcess", id: meta.candidateProcessId, fromStage: before.stage };
      await writeAuditLog({ workspaceId: user.workspaceId, actorId: user.id, entityType: "CandidateProcess", entityId: meta.candidateProcessId, action: "STAGE_CHANGE", changedFields: { fromStage: before.stage, toStage: meta.toStage, source: "from call" } });
    } else if (meta.targetType === "opportunity" && typeof meta.toStage === "string" && recordContext.opportunityId) {
      const before = await prisma.opportunity.findUniqueOrThrow({ where: { id: recordContext.opportunityId }, select: { stage: true } });
      await prisma.opportunity.update({ where: { id: recordContext.opportunityId }, data: { stage: meta.toStage as never, stageEnteredAt: new Date() } });
      const history = await prisma.opportunityStageHistory.create({ data: { opportunityId: recordContext.opportunityId, fromStage: before.stage, toStage: meta.toStage as never, changedById: user.id, notes: "From call" } });
      undo.stageRevert = { type: "opportunity", id: recordContext.opportunityId, historyId: history.id, fromStage: before.stage };
      await writeAuditLog({ workspaceId: user.workspaceId, actorId: user.id, entityType: "Opportunity", entityId: recordContext.opportunityId, action: "STAGE_CHANGE", changedFields: { fromStage: before.stage, toStage: meta.toStage, source: "from call" } });
    } else if (meta.targetType === "mandate" && typeof meta.toStatus === "string" && recordContext.mandateId) {
      const before = await prisma.mandate.findUniqueOrThrow({ where: { id: recordContext.mandateId }, select: { status: true } });
      await prisma.mandate.update({ where: { id: recordContext.mandateId }, data: { status: meta.toStatus as never, statusEnteredAt: new Date() } });
      const history = await prisma.mandateStatusHistory.create({ data: { mandateId: recordContext.mandateId, fromStatus: before.status, toStatus: meta.toStatus as never, changedById: user.id, notes: "From call" } });
      undo.stageRevert = { type: "mandate", id: recordContext.mandateId, historyId: history.id, fromStatus: before.status };
      await writeAuditLog({ workspaceId: user.workspaceId, actorId: user.id, entityType: "Mandate", entityId: recordContext.mandateId, action: "STAGE_CHANGE", changedFields: { fromStatus: before.status, toStatus: meta.toStatus, source: "from call" } });
    }
  }

  await writeAuditLog({ workspaceId: user.workspaceId, actorId: user.id, entityType: "Activity", entityId: activity.id, action: "CREATE", changedFields: { type: "CALL", source: "from call" } });

  return { activityId: activity.id, updatesCount, tasksCount, undo };
}

/** Reverses exactly what `saveCallAndApply` wrote, from the `UndoPlan` the client held onto (see toast-provider's Undo pattern elsewhere in this app). */
export async function undoCallSave(user: SessionUser, undo: UndoPlan): Promise<void> {
  if (undo.createdTaskIds.length > 0) {
    await prisma.task.deleteMany({ where: { id: { in: undo.createdTaskIds }, workspaceId: user.workspaceId } });
  }
  if (undo.candidateRevert) {
    await applyCandidateUpdateRows(undo.candidateRevert.personId, undo.candidateRevert.rows);
  }
  if (undo.opportunityRevert) {
    await applyOpportunityUpdateRows(undo.opportunityRevert.opportunityId, undo.opportunityRevert.rows);
  }
  if (undo.briefRevert) {
    await prisma.opportunity.update({ where: { id: undo.briefRevert.opportunityId }, data: { briefJson: undo.briefRevert.previousBriefJson } });
    if (undo.briefRevert.createdCriterionIds.length > 0) {
      await prisma.mandateCriterion.deleteMany({ where: { id: { in: undo.briefRevert.createdCriterionIds } } });
    }
  }
  if (undo.stageRevert) {
    if (undo.stageRevert.type === "candidateProcess") {
      await prisma.candidateProcess.update({ where: { id: undo.stageRevert.id }, data: { stage: undo.stageRevert.fromStage as never } });
    } else if (undo.stageRevert.type === "opportunity") {
      await prisma.opportunity.update({ where: { id: undo.stageRevert.id }, data: { stage: undo.stageRevert.fromStage as never } });
      await prisma.opportunityStageHistory.delete({ where: { id: undo.stageRevert.historyId } }).catch(() => {});
    } else if (undo.stageRevert.type === "mandate") {
      await prisma.mandate.update({ where: { id: undo.stageRevert.id }, data: { status: undo.stageRevert.fromStatus as never } });
      await prisma.mandateStatusHistory.delete({ where: { id: undo.stageRevert.historyId } }).catch(() => {});
    }
  }
  // Deleting the Activity cascades its ActivityPerson/Opportunity/Mandate links.
  await prisma.activity.delete({ where: { id: undo.activityId, workspaceId: user.workspaceId } }).catch(() => {});
  if (undo.documentId) {
    const doc = await prisma.document.findUnique({ where: { id: undo.documentId } });
    if (doc) {
      await prisma.document.delete({ where: { id: undo.documentId } }).catch(() => {});
      await deleteFileFromStorage(doc.storageKey).catch(() => {});
    }
  }
  await writeAuditLog({ workspaceId: user.workspaceId, actorId: user.id, entityType: "Activity", entityId: undo.activityId, action: "DELETE", changedFields: { undone: true, source: "from call" } });
}
