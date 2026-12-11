"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser, canMutate, canViewMandate, PermissionError } from "@/lib/permissions";
import { writeAuditLog } from "@/lib/audit";

const criterionSchema = z.object({
  id: z.string().optional(),
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).optional().default(""),
  priority: z.enum(["ESSENTIAL", "IMPORTANT", "USEFUL"]),
});

/**
 * Round 11 Pack C (C12): the Overview tab's own Assessment criteria Edit --
 * unlike the mandate form's titles-only rows, this is the one place title,
 * priority, description and order are all editable together, so a full
 * replace (not the form's conservative by-position patch) is the right
 * shape here: whatever's ticked and ordered in the dialog becomes the set.
 */
export async function updateMandateCriteriaAction(mandateId: string, criteria: Array<z.infer<typeof criterionSchema>>) {
  const user = await requireUser();
  if (!canMutate(user.role)) throw new PermissionError();
  if (!(await canViewMandate(user, mandateId))) throw new PermissionError("You do not have access to this mandate.");

  const parsed = z.array(criterionSchema).parse(criteria);

  await prisma.$transaction(async (tx) => {
    const existing = await tx.mandateCriterion.findMany({ where: { mandateId }, select: { id: true } });
    const keepIds = new Set(parsed.map((c) => c.id).filter((id): id is string => Boolean(id)));
    const toDelete = existing.filter((c) => !keepIds.has(c.id)).map((c) => c.id);
    if (toDelete.length > 0) {
      await tx.mandateCriterion.deleteMany({ where: { id: { in: toDelete } } });
    }
    for (let i = 0; i < parsed.length; i++) {
      const c = parsed[i]!;
      if (c.id) {
        await tx.mandateCriterion.update({ where: { id: c.id }, data: { title: c.title, description: c.description, priority: c.priority, position: i } });
      } else {
        await tx.mandateCriterion.create({ data: { mandateId, title: c.title, description: c.description, priority: c.priority, position: i } });
      }
    }
  });

  await writeAuditLog({ workspaceId: user.workspaceId, actorId: user.id, entityType: "Mandate", entityId: mandateId, action: "UPDATE", changedFields: { assessmentCriteria: "edited" } });

  revalidatePath(`/mandates/${mandateId}`);
}
