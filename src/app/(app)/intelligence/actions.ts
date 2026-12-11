"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser, canMutate, PermissionError } from "@/lib/permissions";
import { intelligenceFormSchema } from "@/lib/validation/intelligence";
import { writeAuditLog } from "@/lib/audit";
import { startOfTodayInLondon } from "@/lib/datetime";
import { PRACTICES, areaNameForPractice, type Practice } from "@/lib/practices";
import { OPEN_OPPORTUNITY_STAGES } from "@/lib/rules";
import { deriveRoleFromSignal } from "@/lib/intelligence-signal";
import type { IntelligenceDismissReason, OpportunityStage, Prisma } from "@prisma/client";

/** Mirrors opportunities/actions.ts's own helper -- the dialog submits a practice KEY, not a PracticeArea row id. */
async function practiceAreaIdForPracticeKey(workspaceId: string, practiceKey: string | undefined): Promise<string | null> {
  if (!practiceKey || !(PRACTICES as readonly string[]).includes(practiceKey)) return null;
  const row = await prisma.practiceArea.findFirst({ where: { workspaceId, name: areaNameForPractice(practiceKey as Practice) }, select: { id: true } });
  return row?.id ?? null;
}

export type OpportunityDraftFromSignal = {
  clientOrganizationId: string;
  clientOrganizationName: string;
  clientFromSignal: boolean;
  portfolioCompanyId: string | null;
  portfolioCompanyName: string | null;
  portfolioCompanyFromSignal: boolean;
  practiceKey: Practice | null;
  practiceFromSignal: boolean;
  role: string;
  roleFromSignal: boolean;
  clientContactId: string | null;
  clientContactName: string | null;
  clientContactRole: string | null;
  clientContactFromSignal: boolean;
  clientContactOptions: { id: string; name: string; role: string | null }[];
  stage: string;
  estimatedFeeAmount: string;
  estimatedFeeCurrency: string;
  nextStep: string;
  nextStepFromSignal: boolean;
};

/**
 * Round 5 screen 11 "Create opportunity" dialog's starting values. No AI key
 * is required for this: everything here comes from the signal's own
 * structured fields (its organisation, any "Likely role:" line already
 * written into details by the research agent) and simple relation lookups
 * already in the data model (which fund owns this portfolio company, which
 * client contact covers it) -- not free-text extraction, which would need a
 * real AI call this environment has no key for. Fields with nothing to go
 * on (estimated fee, specifically) are left blank rather than guessed.
 */
export async function getOpportunityDraftFromSignalAction(itemId: string): Promise<OpportunityDraftFromSignal> {
  const user = await requireUser();
  const item = await prisma.intelligenceItem.findUniqueOrThrow({
    where: { id: itemId },
    select: { title: true, organizationId: true, organization: { select: { id: true, name: true, type: true } }, details: true },
  });

  const derivedRole = deriveRoleFromSignal(item.title, item.details);
  const likelyRole = derivedRole?.role;
  const practice = derivedRole?.practice ?? undefined;

  let clientOrganizationId = item.organization.id;
  let clientOrganizationName = item.organization.name;
  let portfolioCompanyId: string | null = null;
  let portfolioCompanyName: string | null = null;

  if (item.organization.type === "PORTFOLIO_COMPANY") {
    const ownership = await prisma.organizationRelationship.findFirst({
      where: { targetOrganizationId: item.organization.id, type: "CURRENT_INVESTOR_IN", investmentStatus: { in: ["CURRENT", "ANNOUNCED"] } },
      orderBy: { investmentDate: "desc" },
      select: { sourceOrganization: { select: { id: true, name: true } } },
    });
    if (ownership) {
      clientOrganizationId = ownership.sourceOrganization.id;
      clientOrganizationName = ownership.sourceOrganization.name;
      portfolioCompanyId = item.organization.id;
      portfolioCompanyName = item.organization.name;
    }
  }

  const clientContacts = await prisma.person.findMany({
    where: { workspaceId: user.workspaceId, archivedAt: null, clientContactProfile: { coveredPortfolioCompanies: { some: { organizationId: clientOrganizationId } } } },
    select: { id: true, firstName: true, lastName: true, clientContactProfile: { select: { roleAtFirm: true } } },
    take: 10,
  });
  const clientContact = clientContacts[0] ?? null;

  return {
    clientOrganizationId,
    clientOrganizationName,
    clientFromSignal: true,
    portfolioCompanyId,
    portfolioCompanyName,
    portfolioCompanyFromSignal: portfolioCompanyId !== null,
    practiceKey: practice ?? null,
    practiceFromSignal: practice !== undefined,
    role: likelyRole ?? "",
    roleFromSignal: Boolean(likelyRole),
    clientContactId: clientContact?.id ?? null,
    clientContactName: clientContact ? `${clientContact.firstName} ${clientContact.lastName}` : null,
    clientContactRole: clientContact?.clientContactProfile?.roleAtFirm ?? null,
    clientContactFromSignal: clientContact !== null,
    clientContactOptions: clientContacts.map((c) => ({ id: c.id, name: `${c.firstName} ${c.lastName}`, role: c.clientContactProfile?.roleAtFirm ?? null })),
    stage: "SIGNAL_IDENTIFIED",
    estimatedFeeAmount: "",
    estimatedFeeCurrency: "GBP",
    nextStep: "Reach out to confirm interest",
    nextStepFromSignal: true,
  };
}

export type CreateOpportunityFromSignalInput = {
  hiringOrganizationId: string;
  portfolioCompanyId: string | null;
  practiceKey: string | null;
  potentialRoleTitle: string;
  leadContactPersonId: string | null;
  stage: OpportunityStage;
  estimatedFeeAmount: number | null;
  estimatedFeeCurrency: string | null;
  nextStepSummary: string;
};

async function fileSignalOnOpportunityActivity(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  opportunityId: string,
  item: { id: string; title: string; sourceUrl: string | null },
  userId: string,
) {
  return tx.activity.create({
    data: {
      workspaceId,
      type: "SYSTEM_EVENT",
      summary: item.title,
      fullNotes: item.sourceUrl ? `Filed from an Intelligence signal. Source: ${item.sourceUrl}` : "Filed from an Intelligence signal.",
      createdById: userId,
      assignedOwnerId: userId,
      opportunities: { create: [{ opportunityId }] },
      intelligenceItems: { create: [{ intelligenceItemId: item.id }] },
    },
  });
}

/** Round 5 screen 11 "Create opportunity" -- the dialog's confirm action, distinct from the older one-click convertIntelligenceToOpportunityAction above. */
export async function createOpportunityFromSignalAction(itemId: string, input: CreateOpportunityFromSignalInput) {
  const user = await requireUser();
  if (!canMutate(user.role)) throw new PermissionError();

  const item = await prisma.intelligenceItem.findUniqueOrThrow({ where: { id: itemId }, select: { id: true, title: true, sourceUrl: true, sourcePersonId: true, ownerId: true, convertedOpportunityId: true } });
  if (item.convertedOpportunityId) redirect(`/opportunities/${item.convertedOpportunityId}`);

  const practiceAreaId = await practiceAreaIdForPracticeKey(user.workspaceId, input.practiceKey ?? undefined);
  const namedOrganization = await prisma.organization.findUniqueOrThrow({
    where: { id: input.portfolioCompanyId ?? input.hiringOrganizationId },
    select: { name: true },
  });
  // Round 11 Pack C review (item 8): "Role at Company", matching opportunityDisplayName() in opportunities/actions.ts.
  const name = input.potentialRoleTitle ? `${input.potentialRoleTitle} at ${namedOrganization.name}` : namedOrganization.name;

  const opportunity = await prisma.$transaction(async (tx) => {
    const created = await tx.opportunity.create({
      data: {
        workspaceId: user.workspaceId,
        name,
        hiringOrganizationId: input.hiringOrganizationId,
        portfolioCompanyId: input.portfolioCompanyId,
        practiceAreaId,
        type: "UNKNOWN",
        potentialRoleTitle: input.potentialRoleTitle || null,
        stage: input.stage,
        stageProbabilityDefault: 5,
        source: "CANDIDATE_INTELLIGENCE",
        sourcePersonId: item.sourcePersonId,
        leadContactPersonId: input.leadContactPersonId,
        ownerId: item.ownerId,
        estimatedFeeAmount: input.estimatedFeeAmount,
        estimatedFeeCurrency: input.estimatedFeeCurrency,
        nextStepSummary: input.nextStepSummary || null,
        createdById: user.id,
        stageHistory: { create: [{ toStage: input.stage, changedById: user.id, notes: `Converted from intelligence item "${item.title}".` }] },
      },
    });

    await tx.intelligenceItem.update({ where: { id: item.id }, data: { convertedOpportunityId: created.id, reviewState: "ACCEPTED" } });
    await fileSignalOnOpportunityActivity(tx, user.workspaceId, created.id, item, user.id);

    await tx.auditLog.create({ data: { workspaceId: user.workspaceId, actorId: user.id, entityType: "IntelligenceItem", entityId: item.id, action: "CONVERSION", changedFields: { convertedToOpportunityId: created.id } } });
    await tx.auditLog.create({ data: { workspaceId: user.workspaceId, actorId: user.id, entityType: "Opportunity", entityId: created.id, action: "CONVERSION", changedFields: { sourceIntelligenceItemId: item.id } } });

    return created;
  });

  revalidatePath(`/intelligence/${itemId}`);
  revalidatePath("/intelligence");
  revalidatePath("/opportunities");
  revalidatePath("/");
  redirect(`/opportunities/${opportunity.id}`);
}

export type OpenOpportunityOption = { id: string; name: string; stage: string };

/** Round 5 screen 11 "Add to existing opportunity" menu item -- open opportunities for the signal's own client organisation. */
export async function searchOpenOpportunitiesForOrganizationAction(organizationId: string, query: string): Promise<OpenOpportunityOption[]> {
  const user = await requireUser();
  const rows = await prisma.opportunity.findMany({
    where: {
      workspaceId: user.workspaceId,
      archivedAt: null,
      stage: { in: OPEN_OPPORTUNITY_STAGES },
      OR: [{ hiringOrganizationId: organizationId }, { portfolioCompanyId: organizationId }],
      name: query.trim() ? { contains: query.trim(), mode: "insensitive" } : undefined,
    },
    orderBy: { updatedAt: "desc" },
    take: 20,
    select: { id: true, name: true, stage: true },
  });
  return rows;
}

/** Round 5 screen 11 "Add to existing opportunity" confirm -- links the signal without creating a new opportunity. */
export async function linkIntelligenceToExistingOpportunityAction(itemId: string, opportunityId: string) {
  const user = await requireUser();
  if (!canMutate(user.role)) throw new PermissionError();

  const item = await prisma.intelligenceItem.findUniqueOrThrow({ where: { id: itemId }, select: { id: true, title: true, sourceUrl: true, convertedOpportunityId: true } });
  if (item.convertedOpportunityId) redirect(`/opportunities/${item.convertedOpportunityId}`);

  await prisma.$transaction(async (tx) => {
    await tx.intelligenceItem.update({ where: { id: item.id }, data: { convertedOpportunityId: opportunityId, reviewState: "ACCEPTED" } });
    await fileSignalOnOpportunityActivity(tx, user.workspaceId, opportunityId, item, user.id);
    await tx.auditLog.create({ data: { workspaceId: user.workspaceId, actorId: user.id, entityType: "IntelligenceItem", entityId: item.id, action: "CONVERSION", changedFields: { convertedToOpportunityId: opportunityId } } });
  });

  revalidatePath(`/intelligence/${itemId}`);
  revalidatePath("/intelligence");
  revalidatePath(`/opportunities/${opportunityId}`);
  redirect(`/opportunities/${opportunityId}`);
}

export type IntelligenceFormState = { errors?: Record<string, string[]>; formValues?: Record<string, unknown>; success?: boolean };

export async function createIntelligenceAction(_prev: IntelligenceFormState, formData: FormData): Promise<IntelligenceFormState> {
  const user = await requireUser();
  if (!canMutate(user.role)) throw new PermissionError();

  const raw = Object.fromEntries(formData.entries());
  const parsed = intelligenceFormSchema.safeParse(raw);
  if (!parsed.success) return { errors: parsed.error.flatten().fieldErrors as Record<string, string[]>, formValues: raw };
  const data = parsed.data;

  const item = await prisma.intelligenceItem.create({
    data: {
      workspaceId: user.workspaceId,
      title: data.title,
      organizationId: data.organizationId,
      type: data.type,
      details: data.details ?? null,
      sourcePersonId: data.sourcePersonId ?? null,
      sourceUrl: data.sourceUrl ?? null,
      dateReceived: data.dateReceived,
      confidence: data.confidence,
      commercialRelevance: data.commercialRelevance,
      confidentiality: data.confidentiality,
      ownerId: data.ownerId,
      followUpRequired: data.followUpRequired ?? false,
      createdById: user.id,
    },
    include: { organization: { select: { name: true } } },
  });

  if (item.commercialRelevance === "HIGH" || item.commercialRelevance === "IMMEDIATE") {
    // Round 9 R9Notifications: "New signal on {organisation}" with the
    // signal's own title underneath, not "High-relevance intelligence:
    // {title}" -- on which record, not just what kind of thing happened.
    await prisma.inAppNotification.create({
      data: {
        userId: item.ownerId,
        type: "INTELLIGENCE_HIGH_PRIORITY",
        title: `New signal on ${item.organization.name}`,
        body: item.title,
        relatedEntityType: "IntelligenceItem",
        relatedEntityId: item.id,
      },
    });
  }

  await writeAuditLog({ workspaceId: user.workspaceId, actorId: user.id, entityType: "IntelligenceItem", entityId: item.id, action: "CREATE" });

  revalidatePath("/intelligence");
  redirect(`/intelligence/${item.id}`);
}

/**
 * Round 6 Part H (I4, R6 screen 06): the signal detail page's "Signal" facts
 * card has an Edit link and the ⋯ menu an Edit item -- neither existed
 * before (there was no update path for a signal's own fields at all, only
 * verify/dismiss/accept/convert). Reuses the Log signal form's own
 * validation (intelligenceFormSchema) so the two forms stay in step; the
 * organisation and owner stay as they were (the edit dialog doesn't show
 * them), so they're read back from the record rather than taken from the
 * submitted form.
 */
export async function updateIntelligenceAction(itemId: string, _prev: IntelligenceFormState, formData: FormData): Promise<IntelligenceFormState> {
  const user = await requireUser();
  if (!canMutate(user.role)) throw new PermissionError();

  const existing = await prisma.intelligenceItem.findUniqueOrThrow({ where: { id: itemId }, select: { organizationId: true, ownerId: true, dateReceived: true } });
  const raw = { ...Object.fromEntries(formData.entries()), organizationId: existing.organizationId, ownerId: existing.ownerId, dateReceived: existing.dateReceived.toISOString().slice(0, 10) };
  const parsed = intelligenceFormSchema.safeParse(raw);
  if (!parsed.success) return { errors: parsed.error.flatten().fieldErrors as Record<string, string[]>, formValues: raw };
  const data = parsed.data;

  await prisma.intelligenceItem.update({
    where: { id: itemId },
    data: {
      title: data.title,
      type: data.type,
      details: data.details ?? null,
      sourceUrl: data.sourceUrl ?? null,
      confidence: data.confidence,
      commercialRelevance: data.commercialRelevance,
    },
  });

  await writeAuditLog({ workspaceId: user.workspaceId, actorId: user.id, entityType: "IntelligenceItem", entityId: itemId, action: "UPDATE" });

  revalidatePath(`/intelligence/${itemId}`);
  revalidatePath("/intelligence");
  return { success: true };
}

/**
 * Round 6 Part H (I4): a plain hard delete with a browser confirm, not the
 * full soft-delete/Undo/Recently-deleted system (lib/delete.ts) the
 * organisation/person/mandate/opportunity records use -- that system's
 * DeletableType, impact lookups and restore path are D1/D2's scope in the
 * next commit, and extending it here risked duplicating or conflicting with
 * that work. A hand-logged or research signal has far fewer dependents than
 * those records (its own sources/tags/links cascade on delete in the
 * schema), so this is a reasonable, honestly-scoped "Delete" for now.
 */
export async function deleteIntelligenceAction(itemId: string) {
  const user = await requireUser();
  if (!canMutate(user.role)) throw new PermissionError();

  const item = await prisma.intelligenceItem.findUniqueOrThrow({ where: { id: itemId }, select: { title: true } });
  await prisma.intelligenceItem.delete({ where: { id: itemId } });

  await writeAuditLog({ workspaceId: user.workspaceId, actorId: user.id, entityType: "IntelligenceItem", entityId: itemId, action: "DELETE", changedFields: { title: item.title } });

  revalidatePath("/intelligence");
  redirect("/intelligence");
}

export async function verifyIntelligenceAction(itemId: string) {
  const user = await requireUser();
  if (!canMutate(user.role)) throw new PermissionError();
  await prisma.intelligenceItem.update({ where: { id: itemId }, data: { confidence: "VERIFIED", verifiedById: user.id, verifiedAt: new Date() } });
  await writeAuditLog({ workspaceId: user.workspaceId, actorId: user.id, entityType: "IntelligenceItem", entityId: itemId, action: "UPDATE", changedFields: { confidence: "VERIFIED" } });
  revalidatePath(`/intelligence/${itemId}`);
}

/**
 * Intelligence -> Opportunity conversion (spec 8.3): preserves source
 * person/activity/organisation, prevents duplicate conversion via the
 * unique convertedOpportunityId, transactional and idempotent.
 *
 * Round 2 section 5 review queue's "Accept & create opportunity" reuses
 * this same action for its one-click bulk path (the research panel's "Do N
 * selected" -- there's no per-item dialog to edit there, see
 * research-panel-provider.tsx), which still needs the same fixes as the
 * dialog's own getOpportunityDraftFromSignalAction above (Round 6 Part H,
 * I3): name "Company · Role" (not "Role · Company", and the portfolio
 * company's own name, not the signal's title verbatim, when there's no
 * role), client set to the portfolio company's owning fund rather than the
 * portfolio company itself, and the role read out of the signal's own text
 * when the agent didn't leave a "Likely role:" line.
 */
export async function convertIntelligenceToOpportunityAction(itemId: string) {
  const user = await requireUser();
  if (!canMutate(user.role)) throw new PermissionError();

  const item = await prisma.intelligenceItem.findUniqueOrThrow({ where: { id: itemId }, include: { organization: { select: { id: true, name: true, type: true } } } });
  if (item.convertedOpportunityId) {
    redirect(`/opportunities/${item.convertedOpportunityId}`);
  }

  const derivedRole = deriveRoleFromSignal(item.title, item.details);
  const practiceAreaId = await practiceAreaIdForPracticeKey(user.workspaceId, derivedRole?.practice);

  let hiringOrganizationId = item.organizationId;
  let portfolioCompanyId: string | null = null;
  if (item.organization.type === "PORTFOLIO_COMPANY") {
    const ownership = await prisma.organizationRelationship.findFirst({
      where: { targetOrganizationId: item.organization.id, type: "CURRENT_INVESTOR_IN", investmentStatus: { in: ["CURRENT", "ANNOUNCED"] } },
      orderBy: { investmentDate: "desc" },
      select: { sourceOrganizationId: true },
    });
    if (ownership) {
      hiringOrganizationId = ownership.sourceOrganizationId;
      portfolioCompanyId = item.organization.id;
    }
  }

  const name = derivedRole ? `${item.organization.name} · ${derivedRole.role}` : item.organization.name;

  const opportunity = await prisma.$transaction(async (tx) => {
    const created = await tx.opportunity.create({
      data: {
        workspaceId: user.workspaceId,
        name,
        hiringOrganizationId,
        portfolioCompanyId,
        practiceAreaId,
        type: "UNKNOWN",
        potentialRoleTitle: derivedRole?.role ?? null,
        stage: "SIGNAL_IDENTIFIED",
        stageProbabilityDefault: 5,
        source: "CANDIDATE_INTELLIGENCE",
        sourcePersonId: item.sourcePersonId,
        ownerId: item.ownerId,
        notes: item.details,
        createdById: user.id,
        stageHistory: { create: [{ toStage: "SIGNAL_IDENTIFIED", changedById: user.id, notes: `Converted from intelligence item "${item.title}".` }] },
      },
    });

    await tx.intelligenceItem.update({ where: { id: item.id }, data: { convertedOpportunityId: created.id, reviewState: "ACCEPTED" } });

    await tx.auditLog.create({
      data: { workspaceId: user.workspaceId, actorId: user.id, entityType: "IntelligenceItem", entityId: item.id, action: "CONVERSION", changedFields: { convertedToOpportunityId: created.id } },
    });
    await tx.auditLog.create({
      data: { workspaceId: user.workspaceId, actorId: user.id, entityType: "Opportunity", entityId: created.id, action: "CONVERSION", changedFields: { sourceIntelligenceItemId: item.id } },
    });

    return created;
  });

  revalidatePath(`/intelligence/${itemId}`);
  revalidatePath("/intelligence");
  revalidatePath("/opportunities");
  revalidatePath("/");
  redirect(`/opportunities/${opportunity.id}`);
}

/** Round 2 section 5 review queue "Accept": files the signal against the company (and any person mentioned) without creating anything else. */
export async function acceptIntelligenceItemAction(itemId: string) {
  const user = await requireUser();
  if (!canMutate(user.role)) throw new PermissionError();

  const item = await prisma.intelligenceItem.update({
    where: { id: itemId },
    data: { reviewState: "ACCEPTED", dismissReason: null, dismissedAt: null },
  });

  await writeAuditLog({ workspaceId: user.workspaceId, actorId: user.id, entityType: "IntelligenceItem", entityId: itemId, action: "UPDATE", changedFields: { reviewState: "ACCEPTED" } });

  revalidatePath("/intelligence");
  revalidatePath("/");
  revalidatePath(`/organisations/${item.organizationId}`);
}

/**
 * Round 4 screen 30 -- the "Accept and add reminder" suggestion for a signal
 * with no direct record to act on (e.g. a new-fund announcement): files the
 * signal and creates a 30-day follow-up task, same shape as the opportunity
 * "Check back in" task.
 */
export async function acceptAndRemindIntelligenceItemAction(itemId: string) {
  const user = await requireUser();
  if (!canMutate(user.role)) throw new PermissionError();

  const item = await prisma.intelligenceItem.findUniqueOrThrow({ where: { id: itemId }, include: { organization: { select: { name: true } } } });

  await prisma.$transaction(async (tx) => {
    const task = await tx.task.create({
      data: {
        workspaceId: user.workspaceId,
        title: `Follow up · ${item.organization.name}`,
        type: "FOLLOW_UP",
        status: "TODO",
        priority: "NORMAL",
        assignedUserId: item.ownerId,
        createdById: user.id,
        dueDate: new Date(startOfTodayInLondon().getTime() + 30 * 24 * 60 * 60 * 1000),
        relatedRecordType: "INTELLIGENCE_ITEM",
        relatedRecordId: item.id,
        intelligenceItems: { create: [{ intelligenceItemId: item.id }] },
      },
    });
    await tx.intelligenceItem.update({ where: { id: item.id }, data: { reviewState: "ACCEPTED", primaryNextTaskId: task.id, dismissReason: null, dismissedAt: null } });
  });

  await writeAuditLog({ workspaceId: user.workspaceId, actorId: user.id, entityType: "IntelligenceItem", entityId: itemId, action: "UPDATE", changedFields: { reviewState: "ACCEPTED" } });

  revalidatePath("/intelligence");
  revalidatePath("/");
  revalidatePath(`/organisations/${item.organizationId}`);
}

/**
 * Round 2 section 5 review queue "Dismiss with a reason". Dismissed items
 * stay visible under the queue's "Dismissed" filter for 30 days (filtered
 * at read time in review-queue.tsx, no extra cron) and the reason feeds
 * back into the next sweep's prompt via dismissContextFor() in
 * lib/intelligence-sweep.ts so the agent learns what to skip.
 */
export async function dismissIntelligenceItemAction(itemId: string, reason: IntelligenceDismissReason) {
  const user = await requireUser();
  if (!canMutate(user.role)) throw new PermissionError();

  await prisma.intelligenceItem.update({
    where: { id: itemId },
    data: { reviewState: "DISMISSED", dismissReason: reason, dismissedAt: new Date() },
  });

  await writeAuditLog({ workspaceId: user.workspaceId, actorId: user.id, entityType: "IntelligenceItem", entityId: itemId, action: "UPDATE", changedFields: { reviewState: "DISMISSED", dismissReason: reason } });

  revalidatePath("/intelligence");
}
