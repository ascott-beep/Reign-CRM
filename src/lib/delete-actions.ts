"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUser, requireAdmin } from "@/lib/permissions";
import { writeAuditLog } from "@/lib/audit";
import type { DeletableType } from "@/lib/delete";

const MODEL = {
  ORGANIZATION: prisma.organization,
  PERSON: prisma.person,
  MANDATE: prisma.mandate,
  OPPORTUNITY: prisma.opportunity,
  ACTIVITY: prisma.activity,
  TASK: prisma.task,
} as const;

const ENTITY_TYPE: Record<DeletableType, string> = {
  ORGANIZATION: "Organization",
  PERSON: "Person",
  MANDATE: "Mandate",
  OPPORTUNITY: "Opportunity",
  ACTIVITY: "Activity",
  TASK: "Task",
};

/** No entry for ACTIVITY -- a note/email/call/meeting has no list page of its own, only the record page(s) it's logged against, which the caller already re-renders with router.refresh(). */
const LIST_PATH: Partial<Record<DeletableType, string>> = {
  ORGANIZATION: "/organisations",
  PERSON: "/people",
  MANDATE: "/mandates",
  OPPORTUNITY: "/opportunities",
  TASK: "/tasks",
};

/** Section 9.3 "Delete" — soft delete (archive) with an optional reason, admin-only. */
export async function deleteRecordAction(type: DeletableType, id: string, reason?: string) {
  const user = await requireUser();
  requireAdmin(user.role);

  const model = MODEL[type] as any;
  await model.findFirstOrThrow({ where: { id, workspaceId: user.workspaceId } });
  await model.update({ where: { id }, data: { archivedAt: new Date(), archivedById: user.id, archiveReason: reason || null } });
  await writeAuditLog({
    workspaceId: user.workspaceId,
    actorId: user.id,
    entityType: ENTITY_TYPE[type],
    entityId: id,
    action: "ARCHIVE",
    changedFields: reason ? { archiveReason: reason } : undefined,
  });

  const listPath = LIST_PATH[type];
  if (listPath) {
    revalidatePath(listPath);
    revalidatePath(`${listPath}/${id}`);
  }
  revalidatePath("/settings/recently-deleted");
}

export async function restoreRecordAction(type: DeletableType, id: string) {
  const user = await requireUser();
  requireAdmin(user.role);

  const model = MODEL[type] as any;
  await model.findFirstOrThrow({ where: { id, workspaceId: user.workspaceId } });
  await model.update({ where: { id }, data: { archivedAt: null, archivedById: null, archiveReason: null } });
  await writeAuditLog({ workspaceId: user.workspaceId, actorId: user.id, entityType: ENTITY_TYPE[type], entityId: id, action: "RESTORE" });

  const listPath = LIST_PATH[type];
  if (listPath) {
    revalidatePath(listPath);
    revalidatePath(`${listPath}/${id}`);
  }
  revalidatePath("/settings/recently-deleted");
}
