"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Prisma, type EmploymentType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireUser, canMutate, PermissionError } from "@/lib/permissions";
import { opportunityFormSchema, stageChangeSchema, createMandateFromOpportunitySchema, convertOpportunityToMandatesSchema, defaultProbabilityFor, CHANCE_OF_WINNING } from "@/lib/validation/opportunity";
import { writeAuditLog, diffFields } from "@/lib/audit";
import { generateMandateReference } from "@/lib/mandate-reference";
import { mandateFieldsFromBriefJson } from "@/lib/mandate-brief";
import { areaNameForPractice, PRACTICES, type Practice } from "@/lib/practices";

/** The opportunity form submits a practice KEY (e.g. "FINANCE"), not a PracticeArea row id -- resolved here against the workspace's seeded rows. */
export async function practiceAreaIdForPracticeKey(workspaceId: string, practiceKey: string | undefined): Promise<string | null> {
  if (!practiceKey || !(PRACTICES as readonly string[]).includes(practiceKey)) return null;
  const row = await prisma.practiceArea.findFirst({ where: { workspaceId, name: areaNameForPractice(practiceKey as Practice) }, select: { id: true } });
  return row?.id ?? null;
}

/** Round 11 Pack C (C2): the multi-select Practice field submits several practice KEYs at once. */
async function practiceAreaIdsForKeys(workspaceId: string, practiceKeys: string[]): Promise<string[]> {
  const valid = practiceKeys.filter((k): k is Practice => (PRACTICES as readonly string[]).includes(k));
  if (valid.length === 0) return [];
  const rows = await prisma.practiceArea.findMany({ where: { workspaceId, name: { in: valid.map((k) => areaNameForPractice(k)) } }, select: { id: true } });
  return rows.map((r) => r.id);
}

export type OpportunityFormState = { errors?: Record<string, string[]>; message?: string; formValues?: Record<string, unknown> };

/** Round 6 Part B (R6 screen 08) — a save that reaches the database must never throw unhandled. */
function saveErrorMessage(error: unknown): string {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") return "Something about this opportunity already exists.";
  }
  return "Something went wrong saving this. Try again.";
}

async function getWorkspaceStageProbabilities(workspaceId: string): Promise<Record<string, number> | null> {
  const workspace = await prisma.workspace.findUnique({ where: { id: workspaceId }, select: { opportunityStageProbabilities: true } });
  return (workspace?.opportunityStageProbabilities as Record<string, number> | null) ?? null;
}

/**
 * Round 11 Pack C (C2): the auto Name field is gone -- the display name is
 * worked out here and stored in Opportunity.name (so every existing reader
 * of that column, board cards included, keeps working unchanged): a role
 * opportunity reads "Role at Company"; a company opportunity (or a role
 * opportunity with no role title yet) just reads "Company". Prefers the
 * portfolio company over the client when both are set, as before.
 */
async function opportunityDisplayName(
  hiringOrganizationId: string,
  kind: "COMPANY" | "ROLE",
  potentialRoleTitle: string | undefined,
  portfolioCompanyId?: string,
) {
  const [org, portfolioCompany] = await Promise.all([
    prisma.organization.findUniqueOrThrow({ where: { id: hiringOrganizationId }, select: { name: true } }),
    portfolioCompanyId ? prisma.organization.findUnique({ where: { id: portfolioCompanyId }, select: { name: true } }) : Promise.resolve(null),
  ]);
  const companyName = portfolioCompany?.name ?? org.name;
  if (kind === "ROLE" && potentialRoleTitle) return `${potentialRoleTitle} at ${companyName}`;
  return companyName;
}

/** Round 11 Pack C (C2): a short, editable task title generated from its type and the record it's for, the same convention as the task form (C5). */
function nextStepTaskTitle(type: string, recordName: string): string {
  const TYPE_WORD: Record<string, string> = {
    RESEARCH: "Research",
    CALL: "Call",
    EMAIL: "Email",
    MEETING: "Meeting",
    SEND_PROPOSAL: "Send proposal to",
    FOLLOW_UP: "Follow up with",
  };
  const word = TYPE_WORD[type] ?? "Follow up with";
  return `${word} ${recordName}`.trim();
}

export async function createOpportunityAction(_prev: OpportunityFormState, formData: FormData): Promise<OpportunityFormState> {
  const user = await requireUser();
  if (!canMutate(user.role)) throw new PermissionError();

  const raw = {
    ...Object.fromEntries(formData.entries()),
    practiceAreaIds: formData.getAll("practiceAreaIds"),
    roleTitles: formData.getAll("roleTitles"),
    roleEmploymentTypes: formData.getAll("roleEmploymentTypes"),
  };
  const parsed = opportunityFormSchema.safeParse(raw);
  if (!parsed.success) return { errors: parsed.error.flatten().fieldErrors as Record<string, string[]>, formValues: raw };
  const data = parsed.data;

  // Round 4 screen 28 "New opportunity": "asks for a first next step, so nothing is
  // created without one" -- schema-optional (edits don't need to resupply one), required here.
  if (!data.firstNextStepType || !data.firstNextStepDueDate) {
    return {
      errors: { firstNextStepType: ["A first next step is required"] },
      formValues: raw,
    };
  }

  const overrides = await getWorkspaceStageProbabilities(user.workspaceId);
  const name = await opportunityDisplayName(data.hiringOrganizationId, data.kind, data.potentialRoleTitle, data.portfolioCompanyId);
  const practiceAreaIds = await practiceAreaIdsForKeys(user.workspaceId, data.practiceAreaIds);
  const stage = data.stage ?? "SIGNAL_IDENTIFIED";
  const chance = data.chanceOfWinning ?? "MEDIUM";
  // Round 11 Pack C (C5 convention): the next task's title names the contact when there is
  // one, else the company -- the same record-name fallback the task form itself uses.
  const contact = data.leadContactPersonId ? await prisma.person.findUnique({ where: { id: data.leadContactPersonId }, select: { firstName: true, lastName: true } }) : null;
  const nextStepRecordName = contact ? `${contact.firstName} ${contact.lastName}` : name;

  let opportunity: Awaited<ReturnType<typeof prisma.opportunity.create>>;
  try {
    opportunity = await prisma.$transaction(async (tx) => {
      const created = await tx.opportunity.create({
        data: {
          workspaceId: user.workspaceId,
          name,
          hiringOrganizationId: data.hiringOrganizationId,
          portfolioCompanyId: data.portfolioCompanyId ?? null,
          kind: data.kind,
          type: data.type,
          stage,
          stageProbabilityDefault: defaultProbabilityFor(stage, overrides),
          probabilityOverride: CHANCE_OF_WINNING[chance],
          isProbabilityOverridden: true,
          // Round 11 Pack C (C2): a company opportunity keeps potentialRoleTitle/employmentType
          // empty -- its roles live in OpportunityRole instead (created below).
          potentialRoleTitle: data.kind === "ROLE" ? (data.potentialRoleTitle ?? null) : null,
          employmentType: data.kind === "ROLE" ? (data.employmentType ?? null) : null,
          source: data.source,
          leadContactPersonId: data.leadContactPersonId ?? null,
          ownerId: data.ownerId,
          estimatedFeeAmount: data.estimatedFeeAmount ?? null,
          estimatedFeeCurrency: data.estimatedFeeCurrency ?? null,
          expectedDecisionDate: data.expectedDecisionDate ?? null,
          notes: data.notes ?? null,
          createdById: user.id,
          stageHistory: { create: [{ toStage: stage as any, changedById: user.id, notes: "Opportunity created." }] },
          practices: practiceAreaIds.length > 0 ? { create: practiceAreaIds.map((practiceAreaId) => ({ practiceAreaId })) } : undefined,
          roles:
            data.kind === "COMPANY" && data.roleTitles.length > 0
              ? {
                  create: data.roleTitles
                    .map((title, i) => ({ title: title.trim(), employmentType: (data.roleEmploymentTypes[i] || undefined) as EmploymentType | undefined, position: i }))
                    .filter((r) => r.title),
                }
              : undefined,
        },
      });

      const task = await tx.task.create({
        data: {
          workspaceId: user.workspaceId,
          title: nextStepTaskTitle(data.firstNextStepType!, nextStepRecordName),
          type: data.firstNextStepType!,
          status: "TODO",
          priority: "NORMAL",
          assignedUserId: data.ownerId,
          createdById: user.id,
          dueDate: data.firstNextStepDueDate!,
          description: data.firstNextStepNote ?? null,
          relatedRecordType: "OPPORTUNITY",
          relatedRecordId: created.id,
          opportunities: { create: [{ opportunityId: created.id }] },
        },
      });
      await tx.opportunity.update({ where: { id: created.id }, data: { primaryNextTaskId: task.id } });

      return created;
    });

    await writeAuditLog({ workspaceId: user.workspaceId, actorId: user.id, entityType: "Opportunity", entityId: opportunity.id, action: "CREATE" });
  } catch (error) {
    return { message: saveErrorMessage(error), formValues: raw };
  }

  revalidatePath("/opportunities");
  redirect(`/opportunities/${opportunity.id}?created=${encodeURIComponent("Opportunity added")}`);
}

export async function updateOpportunityAction(opportunityId: string, _prev: OpportunityFormState, formData: FormData): Promise<OpportunityFormState> {
  const user = await requireUser();
  if (!canMutate(user.role)) throw new PermissionError();

  const raw = {
    ...Object.fromEntries(formData.entries()),
    practiceAreaIds: formData.getAll("practiceAreaIds"),
    roleTitles: formData.getAll("roleTitles"),
    roleEmploymentTypes: formData.getAll("roleEmploymentTypes"),
  };
  const parsed = opportunityFormSchema.safeParse(raw);
  if (!parsed.success) return { errors: parsed.error.flatten().fieldErrors as Record<string, string[]>, formValues: raw };
  const data = parsed.data;

  const before = await prisma.opportunity.findUniqueOrThrow({ where: { id: opportunityId } });
  const name = await opportunityDisplayName(data.hiringOrganizationId, data.kind, data.potentialRoleTitle, data.portfolioCompanyId);
  const practiceAreaIds = await practiceAreaIdsForKeys(user.workspaceId, data.practiceAreaIds);

  try {
    const updated = await prisma.$transaction(async (tx) => {
      const result = await tx.opportunity.update({
        where: { id: opportunityId },
        data: {
          name,
          hiringOrganizationId: data.hiringOrganizationId,
          portfolioCompanyId: data.portfolioCompanyId ?? null,
          kind: data.kind,
          type: data.type,
          // Round 11 Pack C (C2): a company opportunity keeps potentialRoleTitle/employmentType
          // empty -- its roles live in OpportunityRole instead (synced below).
          potentialRoleTitle: data.kind === "ROLE" ? (data.potentialRoleTitle ?? null) : null,
          employmentType: data.kind === "ROLE" ? (data.employmentType ?? null) : null,
          source: data.source,
          leadContactPersonId: data.leadContactPersonId ?? null,
          ownerId: data.ownerId,
          estimatedFeeAmount: data.estimatedFeeAmount ?? null,
          estimatedFeeCurrency: data.estimatedFeeCurrency ?? null,
          expectedDecisionDate: data.expectedDecisionDate ?? null,
          notes: data.notes ?? null,
        },
      });

      // Round 11 Pack C (C2): practices are now multi-select -- replace the set each save,
      // the same convention as the other practice-area join tables in this app.
      await tx.opportunityPractice.deleteMany({ where: { opportunityId } });
      if (practiceAreaIds.length > 0) {
        await tx.opportunityPractice.createMany({ data: practiceAreaIds.map((practiceAreaId) => ({ opportunityId, practiceAreaId })) });
      }

      // Round 11 Pack C (C2): a company opportunity's role rows -- replace the ones not yet
      // converted to a mandate (C13); a role already linked to a mandate is left untouched.
      if (data.kind === "COMPANY") {
        await tx.opportunityRole.deleteMany({ where: { opportunityId, mandateId: null } });
        const titles = data.roleTitles.map((title, i) => ({ title: title.trim(), employmentType: (data.roleEmploymentTypes[i] || undefined) as EmploymentType | undefined })).filter((r) => r.title);
        if (titles.length > 0) {
          const existingCount = await tx.opportunityRole.count({ where: { opportunityId } });
          await tx.opportunityRole.createMany({
            data: titles.map((r, i) => ({ opportunityId, title: r.title, employmentType: r.employmentType, position: existingCount + i })),
          });
        }
      } else {
        await tx.opportunityRole.deleteMany({ where: { opportunityId, mandateId: null } });
      }

      return result;
    });

    await writeAuditLog({
      workspaceId: user.workspaceId,
      actorId: user.id,
      entityType: "Opportunity",
      entityId: opportunityId,
      action: "UPDATE",
      changedFields: diffFields(before as unknown as Record<string, unknown>, updated as unknown as Record<string, unknown>),
    });
  } catch (error) {
    return { message: saveErrorMessage(error), formValues: raw };
  }

  revalidatePath(`/opportunities/${opportunityId}`);
  revalidatePath("/opportunities");
  redirect(`/opportunities/${opportunityId}?created=${encodeURIComponent("Opportunity saved")}`);
}

export async function changeOpportunityStageAction(input: {
  opportunityId: string;
  toStage: string;
  lossReason?: string;
  lossExplanation?: string;
  revisitDate?: Date | string;
  onHoldReason?: string;
  holdReviewDate?: Date | string;
  notes?: string;
}) {
  const user = await requireUser();
  if (!canMutate(user.role)) throw new PermissionError();

  const parsed = stageChangeSchema.safeParse(input);
  if (!parsed.success) throw new Error(parsed.error.issues.map((i) => i.message).join(", "));
  const data = parsed.data;

  if (data.toStage === "LOST" && !data.lossReason) {
    throw new Error("A loss reason is required when moving an opportunity to Lost.");
  }

  const opportunity = await prisma.opportunity.findUniqueOrThrow({ where: { id: data.opportunityId } });
  if (opportunity.stage === data.toStage) return;
  if (opportunity.wonMandateId) {
    throw new Error("This opportunity is already linked to a mandate, its stage can't be changed. Go to the mandate instead.");
  }
  const overrides = await getWorkspaceStageProbabilities(user.workspaceId);

  await prisma.$transaction(async (tx) => {
    await tx.opportunity.update({
      where: { id: data.opportunityId },
      data: {
        stage: data.toStage,
        stageEnteredAt: new Date(),
        stageProbabilityDefault: defaultProbabilityFor(data.toStage, overrides),
        isProbabilityOverridden: false,
        probabilityOverride: null,
        lossReason: data.toStage === "LOST" ? (data.lossReason as any) : null,
        lossExplanation: data.toStage === "LOST" ? (data.lossExplanation ?? null) : null,
        onHoldReason: data.toStage === "ON_HOLD" ? (data.onHoldReason ?? null) : null,
        holdReviewDate: data.toStage === "ON_HOLD" ? (data.holdReviewDate ?? null) : null,
        closedAt: data.toStage === "WON" || data.toStage === "LOST" ? new Date() : null,
      },
    });
    await tx.opportunityStageHistory.create({
      data: {
        opportunityId: data.opportunityId,
        fromStage: opportunity.stage,
        toStage: data.toStage,
        changedById: user.id,
        notes: data.notes ?? null,
      },
    });

    // d05: an optional revisit date creates a follow-up task, not stored on the opportunity itself.
    if (data.toStage === "LOST" && data.revisitDate) {
      await tx.task.create({
        data: {
          workspaceId: user.workspaceId,
          title: `Check back in · ${opportunity.name}`,
          type: "FOLLOW_UP",
          status: "TODO",
          priority: "NORMAL",
          assignedUserId: opportunity.ownerId,
          createdById: user.id,
          dueDate: data.revisitDate,
          relatedRecordType: "OPPORTUNITY",
          relatedRecordId: opportunity.id,
          opportunities: { create: [{ opportunityId: opportunity.id }] },
        },
      });
    }

    // d06: the review date creates a task for the opportunity owner.
    if (data.toStage === "ON_HOLD" && data.holdReviewDate) {
      await tx.task.create({
        data: {
          workspaceId: user.workspaceId,
          title: `Review on-hold opportunity · ${opportunity.name}`,
          type: "FOLLOW_UP",
          status: "TODO",
          priority: "NORMAL",
          assignedUserId: opportunity.ownerId,
          createdById: user.id,
          dueDate: data.holdReviewDate,
          relatedRecordType: "OPPORTUNITY",
          relatedRecordId: opportunity.id,
          opportunities: { create: [{ opportunityId: opportunity.id }] },
        },
      });
    }
  });

  await writeAuditLog({
    workspaceId: user.workspaceId,
    actorId: user.id,
    entityType: "Opportunity",
    entityId: data.opportunityId,
    action: "STAGE_CHANGE",
    changedFields: { fromStage: opportunity.stage, toStage: data.toStage },
  });

  revalidatePath("/opportunities");
  revalidatePath(`/opportunities/${data.opportunityId}`);
}

export async function setProbabilityOverrideAction(opportunityId: string, probability: number) {
  const user = await requireUser();
  if (!canMutate(user.role)) throw new PermissionError();
  await prisma.opportunity.update({
    where: { id: opportunityId },
    data: { probabilityOverride: probability, isProbabilityOverridden: true },
  });
  revalidatePath(`/opportunities/${opportunityId}`);
}

/**
 * Won opportunity -> Mandate conversion. Transactional, preserves a
 * two-way backlink, and is idempotent (guarded by Opportunity.wonMandateId
 * unique + Mandate.sourceOpportunityId unique). d01's dialog submits a
 * FormData with the reviewed/edited fields; a bare opportunityId falls back
 * to sensible defaults from the opportunity itself.
 *
 * Round 4 Part A item 3: pressing Won only opens this dialog — nothing is
 * mutated until it's confirmed. So the stage change to WON happens here,
 * atomically with the mandate it creates, rather than before the dialog
 * opens; a still-open opportunity is moved to WON in the same transaction,
 * one already WON (unconverted) is just converted as before.
 */
export async function convertOpportunityToMandateAction(opportunityId: string, formData?: FormData) {
  const user = await requireUser();
  if (!canMutate(user.role)) throw new PermissionError();

  const raw = formData ? Object.fromEntries(formData.entries()) : {};
  const parsed = createMandateFromOpportunitySchema.partial().safeParse(raw);
  const overrides = parsed.success ? parsed.data : {};

  const opportunity = await prisma.opportunity.findUniqueOrThrow({
    where: { id: opportunityId },
    include: {
      relatedFunds: true,
      functionalSpecialisms: true,
      stakeholders: true,
      activities: { select: { activityId: true } },
      documents: { select: { documentId: true } },
      practices: { select: { practiceAreaId: true } },
      criteria: { select: { id: true } },
    },
  });
  // Round 11 Pack C (C2): practices are now multi-select (OpportunityPractice); Mandate still
  // has one practiceAreaId, so the first linked practice is carried over.
  const practiceAreaId = opportunity.practices[0]?.practiceAreaId ?? null;
  // Round 11 Pack C (C8): a brief taken on a call before the mandate existed -- applied
  // wherever the Convert dialog itself didn't already ask for a value.
  const brief = mandateFieldsFromBriefJson(opportunity.briefJson);

  // Round 6 Part A item 8 (Q8) — the lead contact is stored on the opportunity
  // as a scalar field (leadContactPersonId), separate from the stakeholders
  // list, so it was never carried across: the mandate's hiringManagerPersonId
  // below did get set, but the "Client side" section (mandate.stakeholders)
  // stayed empty even when the opportunity clearly had a known contact.
  const stakeholdersToCarryOver = opportunity.stakeholders.map((s) => ({ personId: s.personId, role: s.role }));
  if (opportunity.leadContactPersonId && !stakeholdersToCarryOver.some((s) => s.personId === opportunity.leadContactPersonId)) {
    stakeholdersToCarryOver.push({ personId: opportunity.leadContactPersonId, role: "HIRING_MANAGER" });
  }

  if (opportunity.stage === "LOST") throw new Error("A lost opportunity can't be converted to a mandate.");
  if (opportunity.wonMandateId) {
    // Already converted — idempotent no-op, just route to the existing mandate.
    redirect(`/mandates/${opportunity.wonMandateId}`);
  }

  const wasAlreadyWon = opportunity.stage === "WON";
  const reference = await generateMandateReference(user.workspaceId);
  const stageProbabilities = wasAlreadyWon ? null : await getWorkspaceStageProbabilities(user.workspaceId);

  const mandate = await prisma.$transaction(async (tx) => {
    if (!wasAlreadyWon) {
      await tx.opportunity.update({
        where: { id: opportunity.id },
        data: {
          stage: "WON",
          stageEnteredAt: new Date(),
          stageProbabilityDefault: defaultProbabilityFor("WON", stageProbabilities),
          isProbabilityOverridden: false,
          probabilityOverride: null,
          closedAt: new Date(),
        },
      });
      await tx.opportunityStageHistory.create({
        data: { opportunityId: opportunity.id, fromStage: opportunity.stage, toStage: "WON", changedById: user.id },
      });
    }

    const created = await tx.mandate.create({
      data: {
        workspaceId: user.workspaceId,
        reference,
        title: overrides.title || opportunity.potentialRoleTitle || opportunity.name,
        hiringOrganizationId: opportunity.hiringOrganizationId,
        portfolioCompanyId: opportunity.portfolioCompanyId,
        sourceOpportunityId: opportunity.id,
        status: "BRIEF_RECEIVED",
        priority: "NORMAL",
        confidentiality: "OPEN",
        ownerId: overrides.ownerId || opportunity.ownerId,
        practiceAreaId,
        employmentType: opportunity.employmentType ?? "PERMANENT",
        hiringManagerPersonId: opportunity.leadContactPersonId,
        minBaseAmount: overrides.minBaseAmount ?? brief.minBaseAmount ?? null,
        maxBaseAmount: overrides.maxBaseAmount ?? brief.maxBaseAmount ?? null,
        startDate: overrides.startDate ?? null,
        baseCurrency: overrides.agreedFeeCurrency ?? brief.baseCurrency ?? opportunity.estimatedFeeCurrency ?? "GBP",
        feeType: "FIXED_FEE",
        fixedFeeAmount: overrides.agreedFeeAmount ?? opportunity.estimatedFeeAmount ?? null,
        fixedFeeCurrency: overrides.agreedFeeCurrency ?? opportunity.estimatedFeeCurrency ?? null,
        engagementModel: overrides.engagementModel ?? (opportunity.type === "RETAINED_SEARCH" ? "RETAINED" : opportunity.type === "INTERIM_ASSIGNMENT" ? "INTERIM" : "CONTINGENT"),
        signedTerms: overrides.signedTerms ?? false,
        // Round 11 Pack C (C8): a brief taken before the mandate existed, carried onto it now.
        roleSummary: brief.roleSummary,
        businessContext: brief.businessContext,
        requiredExperience: brief.requiredExperience,
        preferredExperience: brief.preferredExperience,
        bonusInformation: brief.bonusInformation,
        equityInformation: brief.equityInformation,
        reportsTo: brief.reportsTo,
        city: brief.city,
        countryCode: brief.countryCode,
        workArrangement: brief.workArrangement,
        createdById: user.id,
        relatedFunds: { create: opportunity.relatedFunds.map((f) => ({ organizationId: f.organizationId })) },
        functionalSpecialisms: { create: opportunity.functionalSpecialisms.map((s) => ({ specialismId: s.specialismId })) },
        stakeholders: { create: stakeholdersToCarryOver },
      },
    });

    // Round 11 Pack C (C8 point 7/C13 point 3): assessment criteria taken on a brief call before
    // the mandate existed move with it -- reparented, not copied, so editing them on the mandate
    // doesn't leave a stale duplicate behind on the (now Won) opportunity.
    if (opportunity.criteria.length > 0) {
      await tx.mandateCriterion.updateMany({
        where: { id: { in: opportunity.criteria.map((c) => c.id) } },
        data: { mandateId: created.id, opportunityId: null },
      });
    }

    await tx.mandateStatusHistory.create({
      data: { mandateId: created.id, toStatus: "BRIEF_RECEIVED", changedById: user.id, notes: `Converted from opportunity "${opportunity.name}".` },
    });

    // Round 2 section 2: "everything else carries over automatically... notes, files and activity history" —
    // the opportunity's own activity and file history now also shows on the new mandate (the opportunity keeps
    // its copy too, so nothing already linked to it is lost).
    if (opportunity.activities.length > 0) {
      await tx.activityMandate.createMany({
        data: opportunity.activities.map((a) => ({ activityId: a.activityId, mandateId: created.id })),
        skipDuplicates: true,
      });
    }
    if (opportunity.documents.length > 0) {
      await tx.documentMandate.createMany({
        data: opportunity.documents.map((d) => ({ documentId: d.documentId, mandateId: created.id })),
        skipDuplicates: true,
      });
    }
    if (opportunity.notes?.trim()) {
      const noteActivity = await tx.activity.create({
        data: {
          workspaceId: user.workspaceId,
          type: "NOTE",
          subject: "Notes carried over from the opportunity",
          summary: opportunity.notes,
          fullNotes: opportunity.notes,
          createdById: user.id,
          assignedOwnerId: created.ownerId,
        },
      });
      await tx.activityMandate.create({ data: { activityId: noteActivity.id, mandateId: created.id } });
    }

    await tx.opportunity.update({ where: { id: opportunity.id }, data: { wonMandateId: created.id } });

    await tx.auditLog.create({
      data: {
        workspaceId: user.workspaceId,
        actorId: user.id,
        entityType: "Opportunity",
        entityId: opportunity.id,
        action: "CONVERSION",
        changedFields: { convertedToMandateId: created.id },
      },
    });
    await tx.auditLog.create({
      data: {
        workspaceId: user.workspaceId,
        actorId: user.id,
        entityType: "Mandate",
        entityId: created.id,
        action: "CONVERSION",
        changedFields: { sourceOpportunityId: opportunity.id },
      },
    });

    return created;
  });

  if (!wasAlreadyWon) {
    await writeAuditLog({
      workspaceId: user.workspaceId,
      actorId: user.id,
      entityType: "Opportunity",
      entityId: opportunity.id,
      action: "STAGE_CHANGE",
      changedFields: { fromStage: opportunity.stage, toStage: "WON" },
    });
  }

  revalidatePath(`/opportunities/${opportunityId}`);
  revalidatePath("/opportunities");
  revalidatePath("/mandates");
  // Round 9 bug 11: this redirect carried no toast at all -- CreatedToast on
  // the mandate record page (the same mechanism every other create flow
  // uses) just needed the ?created= param to pick it up.
  redirect(`/mandates/${mandate.id}?created=${encodeURIComponent("Converted to mandate")}`);
}

/**
 * Round 11 Pack C (C13): "Convert to mandates" for a company opportunity -- one mandate per
 * ticked role, each taking that role's title, employment type, and (C8 point 7) brief and
 * criteria, sharing the opportunity's client, portfolio company, contact, practice and source
 * and one Start date. The opportunity moves to Won (if it hasn't already) and links to all of
 * them; Opportunity.wonMandateId keeps pointing at the first one ever created, for existing
 * reads that only ever show "the" mandate.
 */
export async function convertOpportunityToMandatesAction(opportunityId: string, formData: FormData) {
  const user = await requireUser();
  if (!canMutate(user.role)) throw new PermissionError();

  const raw = formData.get("roles");
  let rolesInput: unknown[] = [];
  try {
    rolesInput = raw ? JSON.parse(String(raw)) : [];
  } catch {
    throw new Error("Could not read the ticked roles.");
  }
  const parsed = convertOpportunityToMandatesSchema.safeParse({ startDate: formData.get("startDate"), roles: rolesInput });
  if (!parsed.success) throw new Error(parsed.error.issues.map((i) => i.message).join(", "));
  const data = parsed.data;

  const opportunity = await prisma.opportunity.findUniqueOrThrow({
    where: { id: opportunityId },
    include: {
      relatedFunds: true,
      functionalSpecialisms: true,
      stakeholders: true,
      activities: { select: { activityId: true } },
      documents: { select: { documentId: true } },
      practices: { select: { practiceAreaId: true } },
      roles: true,
    },
  });
  if (opportunity.kind !== "COMPANY") throw new Error("Only a company opportunity converts to several mandates.");
  if (opportunity.stage === "LOST") throw new Error("A lost opportunity can't be converted to a mandate.");

  // Silently skip a role that's already been converted (a second, later conversion of the
  // remaining roles on the same opportunity) rather than creating a duplicate mandate for it.
  const rolesById = new Map(opportunity.roles.map((r) => [r.id, r]));
  const toConvert = data.roles
    .map((r) => ({ ...r, role: rolesById.get(r.roleId) }))
    .filter((r): r is typeof r & { role: NonNullable<typeof r.role> } => Boolean(r.role && !r.role.mandateId));
  if (toConvert.length === 0) {
    redirect(`/opportunities/${opportunityId}`);
  }

  const practiceAreaId = opportunity.practices[0]?.practiceAreaId ?? null;
  const stakeholdersToCarryOver = opportunity.stakeholders.map((s) => ({ personId: s.personId, role: s.role }));
  if (opportunity.leadContactPersonId && !stakeholdersToCarryOver.some((s) => s.personId === opportunity.leadContactPersonId)) {
    stakeholdersToCarryOver.push({ personId: opportunity.leadContactPersonId, role: "HIRING_MANAGER" });
  }

  const wasAlreadyWon = opportunity.stage === "WON";
  const stageProbabilities = wasAlreadyWon ? null : await getWorkspaceStageProbabilities(user.workspaceId);
  const engagementModel = opportunity.type === "RETAINED_SEARCH" ? "RETAINED" : opportunity.type === "INTERIM_ASSIGNMENT" ? "INTERIM" : "CONTINGENT";

  const mandateIds = await prisma.$transaction(async (tx) => {
    if (!wasAlreadyWon) {
      await tx.opportunity.update({
        where: { id: opportunity.id },
        data: {
          stage: "WON",
          stageEnteredAt: new Date(),
          stageProbabilityDefault: defaultProbabilityFor("WON", stageProbabilities),
          isProbabilityOverridden: false,
          probabilityOverride: null,
          closedAt: new Date(),
        },
      });
      await tx.opportunityStageHistory.create({
        data: { opportunityId: opportunity.id, fromStage: opportunity.stage, toStage: "WON", changedById: user.id },
      });
    }

    const createdIds: string[] = [];
    for (const r of toConvert) {
      const brief = mandateFieldsFromBriefJson(r.role.briefJson);
      // Round 11 Pack C (C13): generated inside the same transaction, against tx -- so the
      // second (and later) mandate in this loop sees the reference(s) this loop already
      // created and doesn't collide with them.
      const reference = await generateMandateReference(user.workspaceId, tx);

      const created = await tx.mandate.create({
        data: {
          workspaceId: user.workspaceId,
          reference,
          title: r.role.title,
          hiringOrganizationId: opportunity.hiringOrganizationId,
          portfolioCompanyId: opportunity.portfolioCompanyId,
          sourceOpportunityId: opportunity.id,
          status: "BRIEF_RECEIVED",
          priority: "NORMAL",
          confidentiality: "OPEN",
          ownerId: r.ownerId || opportunity.ownerId,
          practiceAreaId,
          employmentType: r.role.employmentType ?? "PERMANENT",
          hiringManagerPersonId: opportunity.leadContactPersonId,
          minBaseAmount: brief.minBaseAmount ?? null,
          maxBaseAmount: brief.maxBaseAmount ?? null,
          startDate: data.startDate ?? null,
          baseCurrency: r.agreedFeeCurrency ?? brief.baseCurrency ?? opportunity.estimatedFeeCurrency ?? "GBP",
          feeType: "FIXED_FEE",
          fixedFeeAmount: r.agreedFeeAmount ?? null,
          fixedFeeCurrency: r.agreedFeeCurrency ?? opportunity.estimatedFeeCurrency ?? null,
          engagementModel,
          roleSummary: brief.roleSummary,
          businessContext: brief.businessContext,
          requiredExperience: brief.requiredExperience,
          preferredExperience: brief.preferredExperience,
          bonusInformation: brief.bonusInformation,
          equityInformation: brief.equityInformation,
          reportsTo: brief.reportsTo,
          city: brief.city,
          countryCode: brief.countryCode,
          workArrangement: brief.workArrangement,
          createdById: user.id,
          relatedFunds: { create: opportunity.relatedFunds.map((f) => ({ organizationId: f.organizationId })) },
          functionalSpecialisms: { create: opportunity.functionalSpecialisms.map((s) => ({ specialismId: s.specialismId })) },
          stakeholders: { create: stakeholdersToCarryOver },
        },
      });

      await tx.opportunityRole.update({ where: { id: r.role.id }, data: { mandateId: created.id } });

      await tx.mandateCriterion.updateMany({
        where: { opportunityRoleId: r.role.id },
        data: { mandateId: created.id, opportunityRoleId: null },
      });

      await tx.mandateStatusHistory.create({
        data: { mandateId: created.id, toStatus: "BRIEF_RECEIVED", changedById: user.id, notes: `Converted from opportunity "${opportunity.name}" (role: ${r.role.title}).` },
      });

      if (opportunity.activities.length > 0) {
        await tx.activityMandate.createMany({
          data: opportunity.activities.map((a) => ({ activityId: a.activityId, mandateId: created.id })),
          skipDuplicates: true,
        });
      }
      if (opportunity.documents.length > 0) {
        await tx.documentMandate.createMany({
          data: opportunity.documents.map((d) => ({ documentId: d.documentId, mandateId: created.id })),
          skipDuplicates: true,
        });
      }

      await tx.auditLog.create({
        data: {
          workspaceId: user.workspaceId,
          actorId: user.id,
          entityType: "Mandate",
          entityId: created.id,
          action: "CONVERSION",
          changedFields: { sourceOpportunityId: opportunity.id },
        },
      });

      createdIds.push(created.id);
    }

    if (opportunity.notes?.trim() && createdIds[0]) {
      const noteActivity = await tx.activity.create({
        data: {
          workspaceId: user.workspaceId,
          type: "NOTE",
          subject: "Notes carried over from the opportunity",
          summary: opportunity.notes,
          fullNotes: opportunity.notes,
          createdById: user.id,
          assignedOwnerId: user.id,
        },
      });
      await tx.activityMandate.create({ data: { activityId: noteActivity.id, mandateId: createdIds[0] } });
    }

    if (!opportunity.wonMandateId && createdIds[0]) {
      await tx.opportunity.update({ where: { id: opportunity.id }, data: { wonMandateId: createdIds[0] } });
    }

    await tx.auditLog.create({
      data: {
        workspaceId: user.workspaceId,
        actorId: user.id,
        entityType: "Opportunity",
        entityId: opportunity.id,
        action: "CONVERSION",
        changedFields: { convertedToMandateIds: createdIds },
      },
    });

    return createdIds;
  });

  if (!wasAlreadyWon) {
    await writeAuditLog({
      workspaceId: user.workspaceId,
      actorId: user.id,
      entityType: "Opportunity",
      entityId: opportunity.id,
      action: "STAGE_CHANGE",
      changedFields: { fromStage: opportunity.stage, toStage: "WON" },
    });
  }

  revalidatePath(`/opportunities/${opportunityId}`);
  revalidatePath("/opportunities");
  revalidatePath("/mandates");
  const message = mandateIds.length === 1 ? "Created 1 mandate" : `Created ${mandateIds.length} mandates`;
  redirect(`/opportunities/${opportunityId}?created=${encodeURIComponent(message)}`);
}
