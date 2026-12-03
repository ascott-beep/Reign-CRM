import "server-only";
import { prisma } from "@/lib/prisma";
import type { NotificationType } from "@prisma/client";

/**
 * Round 4 screen 05 (R4Notifications). The InAppNotification model already
 * existed in the schema but nothing wrote to it yet — this is the one
 * place that creates a row, so every notification type stays consistent
 * (title, body, the record it links to). Call sites: task reassignment,
 * an interview being scheduled, a high-priority intelligence signal. Other
 * actions (logged emails, invites accepted) can call this the same way
 * when their own sections are built.
 */
export async function createNotification(input: {
  userId: string;
  type: NotificationType;
  title: string;
  body?: string;
  relatedTaskId?: string;
  /** One of "OPPORTUNITY" | "MANDATE" | "ORGANIZATION" | "PERSON" | "TASK" | "INTELLIGENCE_ITEM" -- see hrefForNotification() in notification-bell.tsx. */
  relatedEntityType?: string;
  relatedEntityId?: string;
}) {
  await prisma.inAppNotification.create({
    data: {
      userId: input.userId,
      type: input.type,
      title: input.title,
      body: input.body ?? null,
      relatedTaskId: input.relatedTaskId ?? null,
      relatedEntityType: input.relatedEntityType ?? null,
      relatedEntityId: input.relatedEntityId ?? null,
    },
  });
}

export async function getUnreadNotificationCount(userId: string): Promise<number> {
  return prisma.inAppNotification.count({ where: { userId, readAt: null } });
}

const TASK_TYPE_NOUN: Record<string, string> = {
  CALL: "a call",
  EMAIL: "an email",
  LINKEDIN: "a LinkedIn message",
  RESEARCH: "a research task",
  FOLLOW_UP: "a follow-up",
  MEETING: "a meeting",
  INTERVIEW: "an interview",
  ADMIN: "an admin task",
  OTHER: "a task",
};

/**
 * Round 9 R9Notifications: a task-assigned notification says who assigned
 * it and on which record ("Yagmur assigned you a call / Call Sam Ogilvie ·
 * Vantage Logistics CFO"), not the generic "New task: {title}" this used to
 * read. Looks the task's own links up itself, so every call site that
 * assigns a task gets this for free instead of repeating the lookup.
 */
export async function notifyTaskAssigned(input: { taskId: string; assignedUserId: string; actorName: string; taskType: string; taskTitle: string }) {
  const [person, org, opportunity, mandate] = await Promise.all([
    prisma.taskPerson.findFirst({
      where: { taskId: input.taskId },
      select: { person: { select: { employmentHistories: { where: { isCurrent: true }, take: 1, select: { jobTitle: true, organization: { select: { name: true } }, employerNameFallback: true } } } } },
    }),
    prisma.taskOrganization.findFirst({ where: { taskId: input.taskId }, select: { organization: { select: { name: true } } } }),
    prisma.taskOpportunity.findFirst({ where: { taskId: input.taskId }, select: { opportunity: { select: { name: true, hiringOrganization: { select: { name: true } } } } } }),
    prisma.taskMandate.findFirst({ where: { taskId: input.taskId }, select: { mandate: { select: { title: true, hiringOrganization: { select: { name: true } } } } } }),
  ]);

  let relatedLabel: string | null = null;
  const employment = person?.person.employmentHistories[0];
  if (employment) {
    const org2 = employment.organization?.name ?? employment.employerNameFallback;
    relatedLabel = [employment.jobTitle, org2].filter(Boolean).join(", ");
  } else if (org) {
    relatedLabel = org.organization.name;
  } else if (opportunity) {
    relatedLabel = `${opportunity.opportunity.name} · ${opportunity.opportunity.hiringOrganization.name}`;
  } else if (mandate) {
    relatedLabel = `${mandate.mandate.title} · ${mandate.mandate.hiringOrganization.name}`;
  }

  await createNotification({
    userId: input.assignedUserId,
    type: "TASK_ASSIGNED",
    title: `${input.actorName} assigned you ${TASK_TYPE_NOUN[input.taskType] ?? "a task"}`,
    body: relatedLabel ? `${input.taskTitle} · ${relatedLabel}` : input.taskTitle,
    relatedTaskId: input.taskId,
  });
}
