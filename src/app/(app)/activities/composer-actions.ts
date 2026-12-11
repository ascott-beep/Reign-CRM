"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUser, canMutate, PermissionError } from "@/lib/permissions";
import { syncPrimaryNextTask } from "@/lib/next-task";
import * as graph from "@/lib/graph-client";
import * as gmail from "@/lib/gmail-client";
import type { ActivityType, ActivityOutcome, TaskType, RelatedRecordType } from "@prisma/client";

export type ComposerLinkContext = {
  organizationId?: string;
  personId?: string;
  opportunityId?: string;
  mandateId?: string;
  candidateProcessId?: string;
  intelligenceItemId?: string;
};

export type ComposerKind = "CALL" | "MEETING" | "TASK" | "EMAIL" | "DEADLINE";

/** Round 2 section 4 composer: Call/Meeting/Email can be logged as already done (an Activity) or left scheduled (a Task); Task/Deadline are always scheduled. */
const ACTIVITY_TYPE_FOR: Partial<Record<ComposerKind, ActivityType>> = { CALL: "CALL", MEETING: "MEETING", EMAIL: "EMAIL" };
const TASK_TYPE_FOR: Record<ComposerKind, TaskType> = { CALL: "CALL", MEETING: "MEETING", EMAIL: "EMAIL", TASK: "OTHER", DEADLINE: "OTHER" };

function linkInclude(link: ComposerLinkContext, personId?: string | null) {
  return {
    organizations: link.organizationId ? { create: [{ organizationId: link.organizationId }] } : undefined,
    people: personId ? { create: [{ personId }] } : undefined,
    opportunities: link.opportunityId ? { create: [{ opportunityId: link.opportunityId }] } : undefined,
    mandates: link.mandateId ? { create: [{ mandateId: link.mandateId }] } : undefined,
    candidateProcesses: link.candidateProcessId ? { create: [{ candidateProcessId: link.candidateProcessId }] } : undefined,
    intelligenceItems: link.intelligenceItemId ? { create: [{ intelligenceItemId: link.intelligenceItemId }] } : undefined,
  };
}

function relatedRecord(link: ComposerLinkContext): { relatedRecordType?: RelatedRecordType; relatedRecordId?: string } {
  if (link.mandateId) return { relatedRecordType: "MANDATE", relatedRecordId: link.mandateId };
  if (link.opportunityId) return { relatedRecordType: "OPPORTUNITY", relatedRecordId: link.opportunityId };
  if (link.organizationId) return { relatedRecordType: "ORGANIZATION", relatedRecordId: link.organizationId };
  if (link.personId) return { relatedRecordType: "PERSON", relatedRecordId: link.personId };
  if (link.candidateProcessId) return { relatedRecordType: "CANDIDATE_PROCESS", relatedRecordId: link.candidateProcessId };
  return {};
}

function revalidateLinked(link: ComposerLinkContext) {
  revalidatePath("/tasks");
  if (link.opportunityId) revalidatePath(`/opportunities/${link.opportunityId}`);
  if (link.mandateId) revalidatePath(`/mandates/${link.mandateId}`);
  if (link.personId) revalidatePath(`/people/${link.personId}`);
  if (link.organizationId) revalidatePath(`/organisations/${link.organizationId}`);
}

/**
 * Round 2 section 7 "the composer's Email tab sends through the user's own
 * mailbox, so it lands in their Sent folder." Falls back to logging only
 * (the pre-section-7 behaviour) when the assigned user has no connected,
 * enabled mailbox, or the send itself fails — the Activity is always
 * created either way, just without a real send behind it.
 */
async function trySendComposerEmail(assignedUserId: string, personId: string | null | undefined, subject: string, body: string): Promise<string | null> {
  if (!personId || !body) return null;
  const [connection, person] = await Promise.all([
    prisma.mailboxConnection.findFirst({ where: { userId: assignedUserId, emailSyncEnabled: true, status: "ACTIVE" } }),
    prisma.person.findUnique({ where: { id: personId }, select: { primaryEmail: true } }),
  ]);
  if (!connection || !person?.primaryEmail) return null;

  try {
    const messageId =
      connection.provider === "MICROSOFT"
        ? await graph.sendMail(connection, { to: [person.primaryEmail], subject, body })
        : await gmail.sendMail(connection, { to: [person.primaryEmail], subject, body });
    return messageId || null;
  } catch {
    return null;
  }
}

export async function submitComposerAction(input: {
  kind: ComposerKind;
  markAsDone: boolean;
  subject: string;
  when: string;
  durationMinutes?: number;
  outcome?: ActivityOutcome;
  notes?: string;
  personId?: string | null;
  assignedUserId: string;
  link: ComposerLinkContext;
}) {
  const user = await requireUser();
  if (!canMutate(user.role)) throw new PermissionError();

  const activityType = ACTIVITY_TYPE_FOR[input.kind];
  if (input.markAsDone && activityType) {
    const externalMessageId = activityType === "EMAIL" ? await trySendComposerEmail(input.assignedUserId, input.personId, input.subject, input.notes ?? "") : null;
    await prisma.activity.create({
      data: {
        workspaceId: user.workspaceId,
        type: activityType,
        direction: "OUTBOUND",
        outcome: input.outcome ?? null,
        subject: input.subject,
        occurredAt: new Date(input.when),
        durationMinutes: input.durationMinutes ?? null,
        summary: input.notes ?? null,
        externalMessageId: externalMessageId ?? undefined,
        createdById: user.id,
        assignedOwnerId: input.assignedUserId,
        ...linkInclude(input.link, input.personId),
      },
    });
  } else {
    await prisma.task.create({
      data: {
        workspaceId: user.workspaceId,
        title: input.subject,
        type: TASK_TYPE_FOR[input.kind],
        status: "TODO",
        priority: "NORMAL",
        assignedUserId: input.assignedUserId,
        createdById: user.id,
        dueDate: new Date(input.when),
        description: input.notes || null,
        ...relatedRecord(input.link),
        ...linkInclude(input.link, input.personId),
      },
    });
    await syncPrimaryNextTask(input.link);
  }

  revalidateLinked(input.link);
}

/** Round 2 section 7 "Private flag per email" — only the email's owner or creator can toggle it. */
export async function toggleActivityPrivateAction(activityId: string) {
  const user = await requireUser();
  const activity = await prisma.activity.findUniqueOrThrow({
    where: { id: activityId },
    select: {
      type: true,
      private: true,
      assignedOwnerId: true,
      createdById: true,
      people: { select: { personId: true } },
      organizations: { select: { organizationId: true } },
      opportunities: { select: { opportunityId: true } },
      mandates: { select: { mandateId: true } },
    },
  });
  if (activity.type !== "EMAIL") throw new Error("Only emails can be marked private.");
  if (activity.assignedOwnerId !== user.id && activity.createdById !== user.id) throw new PermissionError();

  await prisma.activity.update({ where: { id: activityId }, data: { private: !activity.private } });
  activity.people.forEach((p) => revalidatePath(`/people/${p.personId}`));
  activity.organizations.forEach((o) => revalidatePath(`/organisations/${o.organizationId}`));
  activity.opportunities.forEach((o) => revalidatePath(`/opportunities/${o.opportunityId}`));
  activity.mandates.forEach((m) => revalidatePath(`/mandates/${m.mandateId}`));
}

/** Round 10 item 5 "Edit" on a timeline note/email/call/meeting -- subject, when it happened, and its notes text. A CALL with a structured AI summary keeps that summary untouched here (only subject/when are editable); its own text comes from `plainSummary`/`notes` for every other type, including a plain-text CALL. */
export async function updateActivityAction(activityId: string, input: { subject?: string | null; occurredAt?: string; summary?: string | null }) {
  const user = await requireUser();
  if (!canMutate(user.role)) throw new PermissionError();

  const activity = await prisma.activity.findFirstOrThrow({
    where: { id: activityId, workspaceId: user.workspaceId },
    select: {
      type: true,
      people: { select: { personId: true } },
      organizations: { select: { organizationId: true } },
      opportunities: { select: { opportunityId: true } },
      mandates: { select: { mandateId: true } },
    },
  });

  await prisma.activity.update({
    where: { id: activityId },
    data: {
      ...(input.subject !== undefined ? { subject: input.subject || null } : {}),
      ...(input.occurredAt !== undefined ? { occurredAt: new Date(input.occurredAt) } : {}),
      ...(input.summary !== undefined
        ? { summary: input.summary || null, ...(activity.type === "NOTE" ? { fullNotes: input.summary || null } : {}) }
        : {}),
    },
  });

  activity.people.forEach((p) => revalidatePath(`/people/${p.personId}`));
  activity.organizations.forEach((o) => revalidatePath(`/organisations/${o.organizationId}`));
  activity.opportunities.forEach((o) => revalidatePath(`/opportunities/${o.opportunityId}`));
  activity.mandates.forEach((m) => revalidatePath(`/mandates/${m.mandateId}`));
}

/**
 * C6: the full "New email" pop-up (email-compose-dialog.tsx), not the small
 * composer popover above -- sends through the user's own connected mailbox
 * with real To/Cc/Bcc and attachments, then logs one Activity. Throws on
 * failure (no connected mailbox, or the send itself failing) so the dialog
 * can show the reason and keep the draft, instead of silently logging
 * nothing the way the quick composer's Email button does.
 */
export async function sendComposedEmailAction(input: {
  link: ComposerLinkContext;
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  body: string;
  attachments: File[];
}): Promise<void> {
  const user = await requireUser();
  if (!canMutate(user.role)) throw new PermissionError();
  if (input.to.length === 0) throw new Error("Add at least one recipient.");
  if (!input.subject.trim()) throw new Error("Add a subject.");

  const connection = await prisma.mailboxConnection.findFirst({ where: { userId: user.id, emailSyncEnabled: true, status: "ACTIVE" } });
  if (!connection) throw new Error("Connect Gmail in Settings, Connections to send email.");

  const attachments = await Promise.all(
    input.attachments.map(async (file) => ({
      filename: file.name,
      mimeType: file.type || "application/octet-stream",
      data: Buffer.from(await file.arrayBuffer()).toString("base64"),
    })),
  );

  let messageId: string;
  try {
    messageId =
      connection.provider === "MICROSOFT"
        ? await graph.sendMail(connection, { to: input.to, cc: input.cc, bcc: input.bcc, subject: input.subject, body: input.body, attachments })
        : await gmail.sendMail(connection, { to: input.to, cc: input.cc, bcc: input.bcc, subject: input.subject, body: input.body, attachments });
  } catch (e) {
    throw new Error(e instanceof Error ? e.message : "Couldn't send that email.");
  }

  const toPeople = input.to.length
    ? await prisma.person.findMany({ where: { workspaceId: user.workspaceId, primaryEmail: { in: input.to } }, select: { id: true } })
    : [];

  await prisma.activity.create({
    data: {
      workspaceId: user.workspaceId,
      type: "EMAIL",
      direction: "OUTBOUND",
      subject: input.subject,
      occurredAt: new Date(),
      summary: input.body.split("\n").slice(0, 4).join("\n"),
      fullNotes: input.body,
      externalMessageId: messageId || undefined,
      createdById: user.id,
      assignedOwnerId: user.id,
      ...linkInclude(input.link),
      people: toPeople.length ? { create: toPeople.map((p) => ({ personId: p.id })) } : undefined,
    },
  });

  revalidateLinked(input.link);
}

export async function submitComposerNoteAction(input: { notes: string; assignedUserId: string; link: ComposerLinkContext }) {
  const user = await requireUser();
  if (!canMutate(user.role)) throw new PermissionError();

  await prisma.activity.create({
    data: {
      workspaceId: user.workspaceId,
      type: "NOTE",
      direction: "NOT_APPLICABLE",
      occurredAt: new Date(),
      summary: input.notes,
      fullNotes: input.notes,
      createdById: user.id,
      assignedOwnerId: input.assignedUserId,
      ...linkInclude(input.link, input.link.personId),
    },
  });

  revalidateLinked(input.link);
}
