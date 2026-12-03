"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUser, canMutate, canViewMandate, PermissionError } from "@/lib/permissions";

/**
 * Round 9 bug 15: the R4 Mandate fees picture shows three instalments for a
 * retained search (Retainer / Shortlist / Completion, each a third of the
 * total fee) and a single one for anything billed as one sum on placement.
 * There's no "add an instalment" screen in any picture, so rather than
 * inventing one, this seeds the standard rows once, the first time the Fees
 * tab is opened on a mandate that has a fee to split and none yet -- a
 * judgment call flagged for Adam to confirm, not something shown directly.
 */
export async function ensureMandateFeeInstalments(mandateId: string) {
  const existing = await prisma.mandateFeeInstalment.count({ where: { mandateId } });
  if (existing > 0) return;

  const mandate = await prisma.mandate.findUnique({
    where: { id: mandateId },
    select: { fixedFeeAmount: true, fixedFeeCurrency: true, baseCurrency: true, engagementModel: true },
  });
  if (!mandate || !mandate.fixedFeeAmount) return;
  const total = Number(mandate.fixedFeeAmount);
  if (!total) return;
  const currency = mandate.fixedFeeCurrency ?? mandate.baseCurrency ?? "GBP";

  const rows =
    mandate.engagementModel === "RETAINED"
      ? [
          { label: "Retainer", trigger: "On signing", amount: total / 3, sortOrder: 0 },
          { label: "Shortlist", trigger: "At shortlist", amount: total / 3, sortOrder: 1 },
          { label: "Completion", trigger: "On placement", amount: total - (2 * total) / 3, sortOrder: 2 },
        ]
      : [{ label: "Fee", trigger: "On placement", amount: total, sortOrder: 0 }];

  await prisma.mandateFeeInstalment.createMany({
    data: rows.map((r) => ({ mandateId, currency, ...r })),
  });
}

export async function markFeeInstalmentInvoicedAction(instalmentId: string) {
  const user = await requireUser();
  if (!canMutate(user.role)) throw new PermissionError();

  const instalment = await prisma.mandateFeeInstalment.findUniqueOrThrow({ where: { id: instalmentId } });
  if (!(await canViewMandate(user, instalment.mandateId))) throw new PermissionError("You do not have access to this mandate.");

  const mandate = await prisma.mandate.findUniqueOrThrow({ where: { id: instalment.mandateId }, select: { paymentTermsDays: true } });
  const now = new Date();
  const due = mandate.paymentTermsDays ? new Date(now.getTime() + mandate.paymentTermsDays * 24 * 60 * 60 * 1000) : null;

  await prisma.mandateFeeInstalment.update({ where: { id: instalmentId }, data: { invoicedAt: now, dueDate: due } });
  revalidatePath(`/mandates/${instalment.mandateId}`);
}

export async function recordFeeInstalmentPaymentAction(instalmentId: string) {
  const user = await requireUser();
  if (!canMutate(user.role)) throw new PermissionError();

  const instalment = await prisma.mandateFeeInstalment.findUniqueOrThrow({ where: { id: instalmentId } });
  if (!(await canViewMandate(user, instalment.mandateId))) throw new PermissionError("You do not have access to this mandate.");

  await prisma.mandateFeeInstalment.update({ where: { id: instalmentId }, data: { paidAt: new Date() } });
  revalidatePath(`/mandates/${instalment.mandateId}`);
}
