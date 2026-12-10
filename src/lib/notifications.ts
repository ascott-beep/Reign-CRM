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

/** The record line under a task-assigned notification's title -- shared by notifyTaskAssigned (write time) and backfillStaleTaskAssignedNotifications (Round 11 A6, for rows written before this wording existed). */
async function taskRelatedLabel(taskId: string): Promise<string | null> {
  const [person, org, opportunity, mandate] = await Promise.all([
    prisma.taskPerson.findFirst({
      where: { taskId },
      select: { person: { select: { employmentHistories: { where: { isCurrent: true }, take: 1, select: { jobTitle: true, organization: { select: { name: true } }, employerNameFallback: true } } } } },
    }),
    prisma.taskOrganization.findFirst({ where: { taskId }, select: { organization: { select: { name: true } } } }),
    prisma.taskOpportunity.findFirst({ where: { taskId }, select: { opportunity: { select: { name: true, hiringOrganization: { select: { name: true } } } } } }),
    prisma.taskMandate.findFirst({ where: { taskId }, select: { mandate: { select: { title: true, hiringOrganization: { select: { name: true } } } } } }),
  ]);

  const employment = person?.person.employmentHistories[0];
  if (employment) {
    const org2 = employment.organization?.name ?? employment.employerNameFallback;
    return [employment.jobTitle, org2].filter(Boolean).join(", ") || null;
  }
  if (org) return org.organization.name;
  if (opportunity) return `${opportunity.opportunity.name} · ${opportunity.opportunity.hiringOrganization.name}`;
  if (mandate) return `${mandate.mandate.title} · ${mandate.mandate.hiringOrganization.name}`;
  return null;
}

/**
 * Round 9 R9Notifications: a task-assigned notification says who assigned
 * it and on which record ("Yagmur assigned you a call / Call Sam Ogilvie ·
 * Vantage Logistics CFO"), not the generic "New task: {title}" this used to
 * read. Looks the task's own links up itself, so every call site that
 * assigns a task gets this for free instead of repeating the lookup.
 *
 * Round 11: no notification when someone assigns a task to themselves --
 * actorId is optional only so existing call sites that genuinely don't know
 * who's acting (there are none left) don't break; every real caller passes
 * it.
 */
export async function notifyTaskAssigned(input: { taskId: string; assignedUserId: string; actorId?: string; actorName: string; taskType: string; taskTitle: string }) {
  if (input.actorId && input.actorId === input.assignedUserId) return;
  const relatedLabel = await taskRelatedLabel(input.taskId);

  await createNotification({
    userId: input.assignedUserId,
    type: "TASK_ASSIGNED",
    title: `${input.actorName} assigned you ${TASK_TYPE_NOUN[input.taskType] ?? "a task"}`,
    body: relatedLabel ? `${input.taskTitle} · ${relatedLabel}` : input.taskTitle,
    relatedTaskId: input.taskId,
  });
}

/**
 * Round 11 A6: "Existing notifications show the new wording too, not only
 * new ones." A TASK_ASSIGNED row written before Round 9's wording change
 * still reads the old "New task: {title}" -- this rewrites any such row to
 * the current format and saves it, so it only ever needs doing once per
 * row. actorName is approximated from the task's own creator (who assigned
 * it isn't separately recorded), which matches every call site today since
 * assigning and creating a task happen in the same action.
 */
export async function backfillStaleTaskAssignedNotifications(notifications: { id: string; type: string; title: string; relatedTaskId: string | null }[]) {
  const stale = notifications.filter((n) => n.type === "TASK_ASSIGNED" && n.relatedTaskId && !n.title.includes(" assigned you "));
  if (stale.length === 0) return new Map<string, { title: string; body: string | null }>();

  const tasks = await prisma.task.findMany({
    where: { id: { in: stale.map((n) => n.relatedTaskId!) } },
    select: { id: true, type: true, title: true, createdBy: { select: { firstName: true } } },
  });
  const taskById = new Map(tasks.map((t) => [t.id, t]));

  const updates = new Map<string, { title: string; body: string | null }>();
  for (const n of stale) {
    const task = taskById.get(n.relatedTaskId!);
    if (!task) continue;
    const relatedLabel = await taskRelatedLabel(task.id);
    const title = `${task.createdBy.firstName} assigned you ${TASK_TYPE_NOUN[task.type] ?? "a task"}`;
    const body = relatedLabel ? `${task.title} · ${relatedLabel}` : task.title;
    updates.set(n.id, { title, body });
  }

  await Promise.all(
    Array.from(updates.entries()).map(([id, { title, body }]) => prisma.inAppNotification.update({ where: { id }, data: { title, body } })),
  );

  return updates;
}
