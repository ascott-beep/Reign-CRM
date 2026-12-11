import "server-only";
import { prisma } from "@/lib/prisma";
import type { Prisma, UserRole } from "@prisma/client";
import { label } from "@/lib/labels";
import { candidateStageLabel, mandateStatusLabel } from "@/lib/rules";
import { canMutate } from "@/lib/permission-rules";
import { repairCallSummariesFor } from "@/lib/call-summary-repair";

export type TimelineItem =
  | {
      kind: "activity";
      id: string;
      date: Date;
      activityType: string;
      direction: string;
      outcome: string | null;
      subject: string | null;
      summary: string | null;
      actorName: string;
      private: boolean;
      canTogglePrivacy: boolean;
      /** Round 8 Part E -- set only for a CALL activity that has a transcript attached. */
      transcriptDocumentId: string | null;
      /** Round 11 Pack C (C6) -- the provider's Message-ID, used to build an "Open email" link on an EMAIL activity that was actually sent (not hand-logged). */
      externalMessageId: string | null;
      /** Round 11 Pack C2 E6 -- the same thread-grouping key the Emails tab uses (externalThreadId, or "single:<activityId>" when there isn't one yet), so "Open email" can open the right thread there. */
      emailThreadKey: string | null;
      /** Round 10 item 5 -- the ⋯ menu's Edit/Delete, gated the same way as the record ⋯ menus (canMutate / admin-only). */
      canEdit: boolean;
      canDelete: boolean;
    }
  | {
      kind: "task";
      id: string;
      date: Date;
      title: string;
      status: string;
      completed: boolean;
      assigneeName: string;
      /** Round 11 Pack B item 2 -- the same Delete the Tasks page itself got, admin-only like every other record delete. */
      canDelete: boolean;
    }
  | {
      kind: "stage_change";
      id: string;
      date: Date;
      /** Already a display label (e.g. "Longlist"), not a raw enum code -- each producer below resolves it with the right domain's own label helper, since no single helper here can tell a CandidateProcessStage from a MandateStatus. */
      fromLabel: string | null;
      toLabel: string;
      actorName: string;
      /** Round 9 bug 10: which mandate this candidate stage change was on, shown on the person's Timeline since a person can be in several mandates at once. */
      context?: string | null;
    }
  | {
      kind: "file";
      id: string;
      date: Date;
      displayName: string;
      category: string;
      documentId: string;
    };

const ACTIVITY_INCLUDE = { createdBy: true, people: { include: { person: true } } } satisfies Prisma.ActivityInclude;
type ActivityWithPeople = Prisma.ActivityGetPayload<{ include: typeof ACTIVITY_INCLUDE }>;

/** Round 2 section 7 "Private flag per email: other users see 'Email with <name>' without the content." */
function mapActivity(activity: ActivityWithPeople, viewerId: string, viewerRole: UserRole): TimelineItem {
  const canTogglePrivacy = viewerId === activity.assignedOwnerId || viewerId === activity.createdById;
  const redact = activity.type === "EMAIL" && activity.private && !canTogglePrivacy;
  const withNames = activity.people.map((p) => `${p.person.firstName} ${p.person.lastName}`).join(", ");

  return {
    kind: "activity",
    id: activity.id,
    date: activity.occurredAt,
    activityType: activity.type,
    direction: activity.direction,
    outcome: activity.outcome,
    subject: redact ? `Email with ${withNames || "contact"}` : activity.subject,
    summary: redact ? null : activity.summary,
    actorName: `${activity.createdBy.firstName} ${activity.createdBy.lastName}`,
    private: activity.private,
    canTogglePrivacy,
    transcriptDocumentId: activity.transcriptDocumentId,
    externalMessageId: activity.externalMessageId,
    emailThreadKey: activity.type === "EMAIL" ? (activity.externalThreadId ?? `single:${activity.id}`) : null,
    canEdit: canMutate(viewerRole),
    canDelete: viewerRole === "ADMIN",
  };
}

/** Opportunity-specific for now — extend with mandate/person/org variants as those pages adopt the same timeline. */
export async function getOpportunityTimeline(opportunityId: string, viewerId: string, viewerRole: UserRole): Promise<TimelineItem[]> {
  // Round 11 Pack C (C7 item 5): self-healing repair for a call saved with a
  // transcript but no proper summary -- fixed in place before the timeline
  // below reads it, so this always shows the repaired version.
  await repairCallSummariesFor({ opportunityId });

  const [activityLinks, taskLinks, stageHistory, documentLinks] = await Promise.all([
    prisma.activityOpportunity.findMany({
      where: { opportunityId, activity: { archivedAt: null } },
      include: { activity: { include: ACTIVITY_INCLUDE } },
    }),
    // Round 3 item 4: History is for what's done — an open task belongs only in Focus
    // (the NextActionCard), never duplicated here until it's completed or cancelled.
    prisma.taskOpportunity.findMany({
      where: { opportunityId, task: { status: { in: ["COMPLETED", "CANCELLED"] }, archivedAt: null } },
      include: { task: { include: { assignedUser: true } } },
    }),
    prisma.opportunityStageHistory.findMany({
      where: { opportunityId },
      include: { changedBy: true },
    }),
    prisma.documentOpportunity.findMany({
      where: { opportunityId },
      include: { document: true },
    }),
  ]);

  const items: TimelineItem[] = [
    ...activityLinks.map((l) => mapActivity(l.activity, viewerId, viewerRole)),
    ...taskLinks.map((l): TimelineItem => ({
      kind: "task",
      id: l.task.id,
      date: l.task.completedAt ?? l.task.dueDate,
      title: l.task.title,
      status: l.task.status,
      completed: l.task.status === "COMPLETED",
      assigneeName: `${l.task.assignedUser.firstName} ${l.task.assignedUser.lastName}`,
      canDelete: viewerRole === "ADMIN",
    })),
    ...stageHistory.map((h): TimelineItem => ({
      kind: "stage_change",
      id: h.id,
      date: h.changedAt,
      fromLabel: h.fromStage ? label(h.fromStage) : null,
      toLabel: label(h.toStage),
      actorName: `${h.changedBy.firstName} ${h.changedBy.lastName}`,
    })),
    ...documentLinks.map((l): TimelineItem => ({
      kind: "file",
      id: l.document.id,
      date: l.document.uploadedAt,
      displayName: l.document.displayName,
      category: l.document.category,
      documentId: l.document.id,
    })),
  ];

  return items.sort((a, b) => b.date.getTime() - a.date.getTime());
}

export async function getPersonTimeline(personId: string, viewerId: string, viewerRole: UserRole): Promise<TimelineItem[]> {
  await repairCallSummariesFor({ personId });

  const [activityLinks, taskLinks, candidateStageHistory] = await Promise.all([
    prisma.activityPerson.findMany({
      where: { personId, activity: { archivedAt: null } },
      include: { activity: { include: ACTIVITY_INCLUDE } },
      take: 50,
    }),
    // Round 3 item 4: History shows only completed/cancelled tasks — open ones live in Focus only.
    prisma.taskPerson.findMany({
      where: { personId, task: { status: { in: ["COMPLETED", "CANCELLED"] }, archivedAt: null } },
      include: { task: { include: { assignedUser: true } } },
    }),
    // Round 9 bug 10: "Add to mandate" (and every later stage move) wrote a
    // CandidateProcessStageHistory row, but this timeline never read it back
    // -- the row existed, nothing showed it. Included here since a candidate
    // can be on several mandates, so each change says which one.
    prisma.candidateProcessStageHistory.findMany({
      where: { candidateProcess: { candidatePersonId: personId } },
      include: { changedBy: true, candidateProcess: { include: { mandate: { select: { title: true } } } } },
      take: 50,
    }),
  ]);

  const items: TimelineItem[] = [
    ...activityLinks.map((l) => mapActivity(l.activity, viewerId, viewerRole)),
    ...taskLinks.map((l): TimelineItem => ({
      kind: "task",
      id: l.task.id,
      date: l.task.completedAt ?? l.task.dueDate,
      title: l.task.title,
      status: l.task.status,
      completed: l.task.status === "COMPLETED",
      assigneeName: `${l.task.assignedUser.firstName} ${l.task.assignedUser.lastName}`,
      canDelete: viewerRole === "ADMIN",
    })),
    ...candidateStageHistory.map((h): TimelineItem => ({
      kind: "stage_change",
      id: h.id,
      date: h.changedAt,
      fromLabel: h.fromStage ? candidateStageLabel(h.fromStage) : null,
      toLabel: candidateStageLabel(h.toStage),
      actorName: `${h.changedBy.firstName} ${h.changedBy.lastName}`,
      context: h.candidateProcess.mandate.title,
    })),
  ];

  return items.sort((a, b) => b.date.getTime() - a.date.getTime());
}

export async function getOrganizationTimeline(organizationId: string, viewerId: string, viewerRole: UserRole): Promise<TimelineItem[]> {
  await repairCallSummariesFor({ organizationId });

  const [activityLinks, taskLinks] = await Promise.all([
    prisma.activityOrganization.findMany({
      where: { organizationId, activity: { archivedAt: null } },
      include: { activity: { include: ACTIVITY_INCLUDE } },
      take: 50,
    }),
    // Round 3 item 4: History shows only completed/cancelled tasks — open ones live in Focus only.
    prisma.taskOrganization.findMany({
      where: { organizationId, task: { status: { in: ["COMPLETED", "CANCELLED"] }, archivedAt: null } },
      include: { task: { include: { assignedUser: true } } },
    }),
  ]);

  const items: TimelineItem[] = [
    ...activityLinks.map((l) => mapActivity(l.activity, viewerId, viewerRole)),
    ...taskLinks.map((l): TimelineItem => ({
      kind: "task",
      id: l.task.id,
      date: l.task.completedAt ?? l.task.dueDate,
      title: l.task.title,
      status: l.task.status,
      completed: l.task.status === "COMPLETED",
      assigneeName: `${l.task.assignedUser.firstName} ${l.task.assignedUser.lastName}`,
      canDelete: viewerRole === "ADMIN",
    })),
  ];

  return items.sort((a, b) => b.date.getTime() - a.date.getTime());
}

export async function getMandateTimeline(mandateId: string, viewerId: string, viewerRole: UserRole): Promise<TimelineItem[]> {
  await repairCallSummariesFor({ mandateId });

  const [activityLinks, taskLinks, statusHistory, documentLinks] = await Promise.all([
    prisma.activityMandate.findMany({
      where: { mandateId, activity: { archivedAt: null } },
      include: { activity: { include: ACTIVITY_INCLUDE } },
    }),
    // Round 3 item 4: History shows only completed/cancelled tasks — open ones live in Focus only.
    prisma.taskMandate.findMany({
      where: { mandateId, task: { status: { in: ["COMPLETED", "CANCELLED"] }, archivedAt: null } },
      include: { task: { include: { assignedUser: true } } },
    }),
    prisma.mandateStatusHistory.findMany({
      where: { mandateId },
      include: { changedBy: true },
    }),
    prisma.documentMandate.findMany({
      where: { mandateId },
      include: { document: true },
    }),
  ]);

  const items: TimelineItem[] = [
    ...activityLinks.map((l) => mapActivity(l.activity, viewerId, viewerRole)),
    ...taskLinks.map((l): TimelineItem => ({
      kind: "task",
      id: l.task.id,
      date: l.task.completedAt ?? l.task.dueDate,
      title: l.task.title,
      status: l.task.status,
      completed: l.task.status === "COMPLETED",
      assigneeName: `${l.task.assignedUser.firstName} ${l.task.assignedUser.lastName}`,
      canDelete: viewerRole === "ADMIN",
    })),
    ...statusHistory.map((h): TimelineItem => ({
      kind: "stage_change",
      id: h.id,
      date: h.changedAt,
      // Round 9 bug 10 cleanup: MandateStatus has no label() override (Section 1
      // left it to mandateStatusLabel() on purpose), so this used to fall through
      // to humanizeEnum and show e.g. "Brief Received" instead of the board's own
      // "Brief" -- the same split-vocabulary bug Section 1 fixed everywhere else.
      fromLabel: h.fromStatus ? mandateStatusLabel(h.fromStatus) : null,
      toLabel: mandateStatusLabel(h.toStatus),
      actorName: `${h.changedBy.firstName} ${h.changedBy.lastName}`,
    })),
    ...documentLinks.map((l): TimelineItem => ({
      kind: "file",
      id: l.document.id,
      date: l.document.uploadedAt,
      displayName: l.document.displayName,
      category: l.document.category,
      documentId: l.document.id,
    })),
  ];

  return items.sort((a, b) => b.date.getTime() - a.date.getTime());
}
