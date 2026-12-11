import "server-only";
import { prisma } from "@/lib/prisma";
import { normalizeName, normalizeWebsiteDomain } from "@/lib/normalize";
import { generateMandateReference } from "@/lib/mandate-reference";
import { findPersonDuplicates, findOrganizationDuplicates, findOpportunityDuplicates, findMandateDuplicates } from "@/lib/duplicates";
import { mapRawRow, coerceRow } from "@/lib/import/row-engine";
import { fieldsFor } from "@/lib/import/fields";
import { resolveOrCreateOrganization } from "@/lib/import/organization-resolve";
import { matchOwner } from "@/lib/import/user-match";
import type { ColumnMapping, DuplicateChoice, ImportEntityTypeKey } from "@/lib/import/types";

export type CreatedIdsBucket = Partial<Record<"Person" | "Organization" | "Opportunity" | "Mandate", string[]>>;

function addCreatedId(bucket: CreatedIdsBucket, model: keyof CreatedIdsBucket, id: string) {
  (bucket[model] ??= []).push(id);
}

/** Merge rule, applied literally: only fields that are currently empty on the existing record are filled in; a field that already has a value is never touched. */
function mergeOnlyEmpty<T extends Record<string, unknown>>(existing: T, incoming: Partial<T>): Partial<T> {
  const patch: Partial<T> = {};
  for (const [key, value] of Object.entries(incoming)) {
    if (value === undefined || value === null || value === "") continue;
    const current = existing[key as keyof T];
    const isEmpty = current === null || current === undefined || current === "";
    if (isEmpty) patch[key as keyof T] = value as T[keyof T];
  }
  return patch;
}

async function findPersonByName(workspaceId: string, fullName: string): Promise<string | null> {
  const trimmed = fullName.trim();
  if (!trimmed) return null;
  const [firstName, ...rest] = trimmed.split(/\s+/);
  const lastName = rest.join(" ") || firstName!;
  const matches = await findPersonDuplicates(workspaceId, { firstName: firstName!, lastName, primaryEmail: null });
  const best = matches[0];
  return best && best.score >= 0.85 ? best.id : null;
}

type TagTarget = "person" | "organization" | "opportunity" | "mandate";

async function findOrCreateTag(workspaceId: string, name: string) {
  const trimmed = name.trim();
  return prisma.tag.upsert({
    where: { workspaceId_name: { workspaceId, name: trimmed } },
    update: {},
    create: { workspaceId, name: trimmed, colorToken: "neutral" },
  });
}

async function applyTags(workspaceId: string, target: TagTarget, entityId: string, tagValues: string[]) {
  const names = tagValues
    .flatMap((v) => v.split(/[,;|]/))
    .map((n) => n.trim())
    .filter(Boolean);
  for (const name of Array.from(new Set(names))) {
    const tag = await findOrCreateTag(workspaceId, name);
    if (target === "person") await prisma.tagOnPerson.upsert({ where: { tagId_personId: { tagId: tag.id, personId: entityId } }, update: {}, create: { tagId: tag.id, personId: entityId } });
    else if (target === "organization") await prisma.tagOnOrganization.upsert({ where: { tagId_organizationId: { tagId: tag.id, organizationId: entityId } }, update: {}, create: { tagId: tag.id, organizationId: entityId } });
    else if (target === "opportunity") await prisma.tagOnOpportunity.upsert({ where: { tagId_opportunityId: { tagId: tag.id, opportunityId: entityId } }, update: {}, create: { tagId: tag.id, opportunityId: entityId } });
    else await prisma.tagOnMandate.upsert({ where: { tagId_mandateId: { tagId: tag.id, mandateId: entityId } }, update: {}, create: { tagId: tag.id, mandateId: entityId } });
  }
}

async function applyNote(workspaceId: string, target: TagTarget, entityId: string, userId: string, noteEntries: { column: string; value: string }[]) {
  if (noteEntries.length === 0) return;
  const summary = noteEntries.map((n) => `${n.column}: ${n.value}`).join("\n");
  await prisma.activity.create({
    data: {
      workspaceId,
      type: "NOTE",
      direction: "NOT_APPLICABLE",
      occurredAt: new Date(),
      summary,
      createdById: userId,
      assignedOwnerId: userId,
      people: target === "person" ? { create: [{ personId: entityId }] } : undefined,
      organizations: target === "organization" ? { create: [{ organizationId: entityId }] } : undefined,
      opportunities: target === "opportunity" ? { create: [{ opportunityId: entityId }] } : undefined,
      mandates: target === "mandate" ? { create: [{ mandateId: entityId }] } : undefined,
    },
  });
}

export type ProcessedRowOutcome = { result: "created" | "merged" | "skipped" | "error"; message?: string };

function toBoolean(raw: string | undefined): boolean | undefined {
  if (!raw) return undefined;
  return ["true", "yes", "y", "1"].includes(raw.trim().toLowerCase());
}

async function processPerson(workspaceId: string, userId: string, fields: Record<string, string>, tagValues: string[], noteEntries: { column: string; value: string }[], duplicateChoice: DuplicateChoice | undefined, createdIds: CreatedIdsBucket): Promise<ProcessedRowOutcome> {
  const email = fields.primaryEmail?.toLowerCase() || null;
  const existingMatches = duplicateChoice === "create" ? [] : await findPersonDuplicates(workspaceId, { firstName: fields.firstName ?? "", lastName: fields.lastName ?? "", primaryEmail: email });
  const existing = existingMatches[0];

  let currentOrganizationOverrideId: string | null = null;
  if (fields.currentOrganizationOverrideId) {
    const org = await resolveOrCreateOrganization(workspaceId, userId, fields.currentOrganizationOverrideId);
    currentOrganizationOverrideId = org.id;
    if (org.created) addCreatedId(createdIds, "Organization", org.id);
  }
  const relationshipOwnerId = fields.relationshipOwnerId ? await matchOwner(workspaceId, fields.relationshipOwnerId) : null;

  // Mirrors createPersonAction/updatePersonAction's own personCategory -> personTypes derivation,
  // so an imported row ends up with the same shape as one entered by hand.
  const isCandidate = fields.personCategory === "CANDIDATE";
  const isClientContact = fields.personCategory === "CLIENT_CONTACT";
  const personTypes = fields.personCategory ? [fields.personCategory as never] : [];

  if (existing && duplicateChoice !== "create") {
    if (duplicateChoice === "skip") return { result: "skipped" };

    const current = await prisma.person.findUniqueOrThrow({ where: { id: existing.id } });
    const patch = mergeOnlyEmpty(current as unknown as Record<string, unknown>, {
      preferredName: fields.preferredName || undefined,
      pronouns: fields.pronouns || undefined,
      primaryEmail: email || undefined,
      secondaryEmail: fields.secondaryEmail || undefined,
      primaryPhone: fields.primaryPhone || undefined,
      linkedinUrl: fields.linkedinUrl || undefined,
      city: fields.city || undefined,
      region: fields.region || undefined,
      countryCode: fields.countryCode?.toUpperCase() || undefined,
      personCategory: fields.personCategory || undefined,
      relationshipStatus: fields.relationshipStatus || undefined,
      headlineOverride: fields.currentTitle || undefined,
      currentOrganizationOverrideId: currentOrganizationOverrideId || undefined,
      relationshipOwnerId: relationshipOwnerId || undefined,
      source: fields.source || undefined,
      sourceUrl: fields.sourceUrl || undefined,
      summary: fields.summary || undefined,
      doNotContact: toBoolean(fields.doNotContact),
    });
    await prisma.person.update({ where: { id: existing.id }, data: patch as any });

    if (isCandidate) {
      const currentProfile = await prisma.candidateProfile.findUnique({ where: { personId: existing.id } });
      const incoming = {
        seniorityValues: fields.seniority ? [fields.seniority as never] : undefined,
        currentBaseAmount: fields.currentBaseAmount ? Number(fields.currentBaseAmount) : undefined,
        currentBaseCurrency: fields.currentBaseCurrency || undefined,
        noticePeriodValue: fields.noticePeriodValue ? Number(fields.noticePeriodValue) : undefined,
        noticePeriodUnit: fields.noticePeriodUnit || undefined,
        lookingStatus: (fields.lookingStatus as never) || undefined,
        equityType: (fields.equityType as never) || undefined,
        peBackedRolesCount: fields.peBackedRolesCount ? Number(fields.peBackedRolesCount) : undefined,
        exitsDelivered: fields.exitsDelivered ? Number(fields.exitsDelivered) : undefined,
      };
      if (currentProfile) {
        const profilePatch = mergeOnlyEmpty(currentProfile as unknown as Record<string, unknown>, {
          ...incoming,
          seniorityValues: currentProfile.seniorityValues.length === 0 ? incoming.seniorityValues : undefined,
        });
        if (Object.keys(profilePatch).length > 0) await prisma.candidateProfile.update({ where: { personId: existing.id }, data: profilePatch as any });
      } else {
        await prisma.candidateProfile.create({
          data: { personId: existing.id, status: "PROSPECT", rating: "NOT_RATED", consentStatus: "NOT_REQUESTED", legalBasis: "NOT_SET", ...incoming, seniorityValues: incoming.seniorityValues ?? [] },
        });
      }
    }
    if (isClientContact) {
      const currentProfile = await prisma.clientContactProfile.findUnique({ where: { personId: existing.id } });
      const incoming = {
        roleAtFirm: (fields.roleAtFirm as never) || undefined,
        relationship: (fields.contactRelationship as never) || undefined,
        decisionRole: (fields.decisionRole as never) || undefined,
      };
      if (currentProfile) {
        const profilePatch = mergeOnlyEmpty(currentProfile as unknown as Record<string, unknown>, incoming);
        if (Object.keys(profilePatch).length > 0) await prisma.clientContactProfile.update({ where: { personId: existing.id }, data: profilePatch as any });
      } else {
        await prisma.clientContactProfile.create({ data: { personId: existing.id, ...incoming } });
      }
    }

    await applyTags(workspaceId, "person", existing.id, tagValues);
    await applyNote(workspaceId, "person", existing.id, userId, noteEntries);
    return { result: "merged" };
  }

  const created = await prisma.person.create({
    data: {
      workspaceId,
      firstName: fields.firstName ?? "",
      lastName: fields.lastName ?? "",
      preferredName: fields.preferredName || null,
      pronouns: fields.pronouns || null,
      primaryEmail: email,
      secondaryEmail: fields.secondaryEmail || null,
      primaryPhone: fields.primaryPhone || null,
      linkedinUrl: fields.linkedinUrl || null,
      city: fields.city || null,
      region: fields.region || null,
      countryCode: fields.countryCode?.toUpperCase() || null,
      personTypes,
      personCategory: (fields.personCategory as any) || null,
      headlineOverride: fields.currentTitle || null,
      currentOrganizationOverrideId,
      relationshipOwnerId,
      relationshipStatus: (fields.relationshipStatus as any) || "RESEARCH_ONLY",
      source: fields.source || "Import",
      sourceUrl: fields.sourceUrl || null,
      summary: fields.summary || null,
      doNotContact: toBoolean(fields.doNotContact) ?? false,
      createdById: userId,
      candidateProfile: isCandidate
        ? {
            create: {
              status: "PROSPECT",
              rating: "NOT_RATED",
              consentStatus: "NOT_REQUESTED",
              legalBasis: "NOT_SET",
              seniorityValues: fields.seniority ? ([fields.seniority] as never) : [],
              currentBaseAmount: fields.currentBaseAmount ? Number(fields.currentBaseAmount) : null,
              currentBaseCurrency: fields.currentBaseCurrency || null,
              noticePeriodValue: fields.noticePeriodValue ? Number(fields.noticePeriodValue) : null,
              noticePeriodUnit: fields.noticePeriodUnit || null,
              lookingStatus: (fields.lookingStatus as any) || null,
              equityType: (fields.equityType as any) || null,
              peBackedRolesCount: fields.peBackedRolesCount ? Number(fields.peBackedRolesCount) : null,
              exitsDelivered: fields.exitsDelivered ? Number(fields.exitsDelivered) : null,
            },
          }
        : undefined,
      clientContactProfile: isClientContact
        ? {
            create: {
              roleAtFirm: (fields.roleAtFirm as any) || null,
              relationship: (fields.contactRelationship as any) || null,
              decisionRole: (fields.decisionRole as any) || null,
            },
          }
        : undefined,
    },
  });
  addCreatedId(createdIds, "Person", created.id);
  await applyTags(workspaceId, "person", created.id, tagValues);
  await applyNote(workspaceId, "person", created.id, userId, noteEntries);
  return { result: "created" };
}

async function processOrganization(workspaceId: string, userId: string, fields: Record<string, string>, tagValues: string[], noteEntries: { column: string; value: string }[], duplicateChoice: DuplicateChoice | undefined, createdIds: CreatedIdsBucket): Promise<ProcessedRowOutcome> {
  const existingMatches = duplicateChoice === "create" ? [] : await findOrganizationDuplicates(workspaceId, { name: fields.name ?? "", website: fields.website || null });
  const existing = existingMatches[0];
  const relationshipOwnerId = fields.relationshipOwnerId ? await matchOwner(workspaceId, fields.relationshipOwnerId) : null;

  if (existing && duplicateChoice !== "create") {
    if (duplicateChoice === "skip") return { result: "skipped" };
    const current = await prisma.organization.findUniqueOrThrow({ where: { id: existing.id } });
    const patch = mergeOnlyEmpty(current as unknown as Record<string, unknown>, {
      website: fields.website || undefined,
      linkedinUrl: fields.linkedinUrl || undefined,
      hqCity: fields.hqCity || undefined,
      hqRegion: fields.hqRegion || undefined,
      hqCountryCode: fields.hqCountryCode?.toUpperCase() || undefined,
      employeeCountMin: fields.employeeCountMin ? Number(fields.employeeCountMin) : undefined,
      employeeCountMax: fields.employeeCountMax ? Number(fields.employeeCountMax) : undefined,
      description: fields.description || undefined,
      internalSummary: fields.internalSummary || undefined,
      relationshipOwnerId: relationshipOwnerId || undefined,
      source: fields.source || undefined,
      sourceUrl: fields.sourceUrl || undefined,
      aumAmount: fields.aumAmount ? Number(fields.aumAmount) : undefined,
      aumCurrency: fields.aumCurrency || undefined,
      currentFundName: fields.currentFundName || undefined,
      fundSizeAmount: fields.fundSizeAmount ? Number(fields.fundSizeAmount) : undefined,
      fundSizeCurrency: fields.fundSizeCurrency || undefined,
      fundVintageYear: fields.fundVintageYear ? Number(fields.fundVintageYear) : undefined,
      portfolioClassification: (fields.portfolioClassification as any) || undefined,
      businessModelSummary: fields.businessModelSummary || undefined,
      investmentThesisSummary: fields.investmentThesisSummary || undefined,
      revenueAmount: fields.revenueAmount ? Number(fields.revenueAmount) : undefined,
      revenueCurrency: fields.revenueCurrency || undefined,
      ebitdaAmount: fields.ebitdaAmount ? Number(fields.ebitdaAmount) : undefined,
      ebitdaCurrency: fields.ebitdaCurrency || undefined,
      likelyExitWindow: fields.likelyExitWindow || undefined,
    });
    await prisma.organization.update({ where: { id: existing.id }, data: patch as any });
    await applyTags(workspaceId, "organization", existing.id, tagValues);
    await applyNote(workspaceId, "organization", existing.id, userId, noteEntries);
    return { result: "merged" };
  }

  const created = await prisma.organization.create({
    data: {
      workspaceId,
      name: fields.name ?? "",
      normalizedName: normalizeName(fields.name ?? ""),
      type: (fields.type as any) || "OTHER_COMPANY",
      status: (fields.status as any) || "RESEARCH",
      website: fields.website || null,
      normalizedWebsiteDomain: normalizeWebsiteDomain(fields.website || null),
      linkedinUrl: fields.linkedinUrl || null,
      hqCity: fields.hqCity || null,
      hqRegion: fields.hqRegion || null,
      hqCountryCode: fields.hqCountryCode?.toUpperCase() || null,
      employeeCountMin: fields.employeeCountMin ? Number(fields.employeeCountMin) : null,
      employeeCountMax: fields.employeeCountMax ? Number(fields.employeeCountMax) : null,
      description: fields.description || null,
      internalSummary: fields.internalSummary || null,
      accountPriority: (fields.accountPriority as any) || "UNSCORED",
      relationshipOwnerId,
      source: fields.source || "Import",
      sourceUrl: fields.sourceUrl || null,
      aumAmount: fields.aumAmount ? Number(fields.aumAmount) : null,
      aumCurrency: fields.aumCurrency || null,
      currentFundName: fields.currentFundName || null,
      fundSizeAmount: fields.fundSizeAmount ? Number(fields.fundSizeAmount) : null,
      fundSizeCurrency: fields.fundSizeCurrency || null,
      fundVintageYear: fields.fundVintageYear ? Number(fields.fundVintageYear) : null,
      portfolioClassification: (fields.portfolioClassification as any) || null,
      businessModelSummary: fields.businessModelSummary || null,
      investmentThesisSummary: fields.investmentThesisSummary || null,
      revenueAmount: fields.revenueAmount ? Number(fields.revenueAmount) : null,
      revenueCurrency: fields.revenueCurrency || null,
      ebitdaAmount: fields.ebitdaAmount ? Number(fields.ebitdaAmount) : null,
      ebitdaCurrency: fields.ebitdaCurrency || null,
      likelyExitWindow: fields.likelyExitWindow || null,
      createdById: userId,
    },
  });
  addCreatedId(createdIds, "Organization", created.id);
  await applyTags(workspaceId, "organization", created.id, tagValues);
  await applyNote(workspaceId, "organization", created.id, userId, noteEntries);
  return { result: "created" };
}

async function processOpportunity(workspaceId: string, userId: string, fields: Record<string, string>, tagValues: string[], noteEntries: { column: string; value: string }[], duplicateChoice: DuplicateChoice | undefined, createdIds: CreatedIdsBucket): Promise<ProcessedRowOutcome> {
  const org = await resolveOrCreateOrganization(workspaceId, userId, fields.hiringOrganizationId ?? "");
  if (org.created) addCreatedId(createdIds, "Organization", org.id);

  let portfolioCompanyId: string | null = null;
  if (fields.portfolioCompanyId) {
    const portfolioCompany = await resolveOrCreateOrganization(workspaceId, userId, fields.portfolioCompanyId);
    portfolioCompanyId = portfolioCompany.id;
    if (portfolioCompany.created) addCreatedId(createdIds, "Organization", portfolioCompany.id);
  }

  const existingMatches = duplicateChoice === "create" ? [] : await findOpportunityDuplicates(workspaceId, { hiringOrganizationId: org.id, potentialRoleTitle: fields.potentialRoleTitle, name: fields.name });
  const existing = existingMatches[0];

  const ownerId = (fields.ownerId ? await matchOwner(workspaceId, fields.ownerId) : null) ?? userId;
  const leadContactPersonId = fields.leadContactPersonId ? await findPersonByName(workspaceId, fields.leadContactPersonId) : null;

  if (existing && duplicateChoice !== "create") {
    if (duplicateChoice === "skip") return { result: "skipped" };
    const current = await prisma.opportunity.findUniqueOrThrow({ where: { id: existing.id } });
    const patch = mergeOnlyEmpty(current as unknown as Record<string, unknown>, {
      portfolioCompanyId: portfolioCompanyId || undefined,
      potentialRoleTitle: fields.potentialRoleTitle || undefined,
      leadContactPersonId: leadContactPersonId || undefined,
      employmentType: (fields.employmentType as any) || undefined,
      estimatedFeeAmount: fields.estimatedFeeAmount ? Number(fields.estimatedFeeAmount) : undefined,
      estimatedFeeCurrency: fields.estimatedFeeCurrency || undefined,
      nextStepSummary: fields.nextStepSummary || undefined,
      notes: fields.notes || undefined,
    });
    await prisma.opportunity.update({ where: { id: existing.id }, data: patch as any });
    await applyTags(workspaceId, "opportunity", existing.id, tagValues);
    await applyNote(workspaceId, "opportunity", existing.id, userId, noteEntries);
    return { result: "merged" };
  }

  const orgRow = await prisma.organization.findUniqueOrThrow({ where: { id: org.id }, select: { name: true } });
  const companyName = portfolioCompanyId ? (await prisma.organization.findUnique({ where: { id: portfolioCompanyId }, select: { name: true } }))?.name ?? orgRow.name : orgRow.name;
  // Round 11 Pack C review (item 8): "Role at Company", matching opportunityDisplayName() in opportunities/actions.ts.
  const name = fields.name || (fields.potentialRoleTitle ? `${fields.potentialRoleTitle} at ${companyName}` : companyName);

  const created = await prisma.opportunity.create({
    data: {
      workspaceId,
      name,
      hiringOrganizationId: org.id,
      portfolioCompanyId,
      type: (fields.type as any) || "UNKNOWN",
      stage: (fields.stage as any) || "SIGNAL_IDENTIFIED",
      potentialRoleTitle: fields.potentialRoleTitle || null,
      source: (fields.source as any) || "OTHER",
      employmentType: (fields.employmentType as any) || null,
      leadContactPersonId,
      ownerId,
      estimatedFeeAmount: fields.estimatedFeeAmount ? Number(fields.estimatedFeeAmount) : null,
      estimatedFeeCurrency: fields.estimatedFeeCurrency || null,
      expectedDecisionDate: fields.expectedDecisionDate ? new Date(fields.expectedDecisionDate) : null,
      nextStepSummary: fields.nextStepSummary || null,
      notes: fields.notes || null,
      createdById: userId,
    },
  });
  addCreatedId(createdIds, "Opportunity", created.id);
  await applyTags(workspaceId, "opportunity", created.id, tagValues);
  await applyNote(workspaceId, "opportunity", created.id, userId, noteEntries);
  return { result: "created" };
}

async function processMandate(workspaceId: string, userId: string, fields: Record<string, string>, tagValues: string[], noteEntries: { column: string; value: string }[], duplicateChoice: DuplicateChoice | undefined, createdIds: CreatedIdsBucket): Promise<ProcessedRowOutcome> {
  const org = await resolveOrCreateOrganization(workspaceId, userId, fields.hiringOrganizationId ?? "");
  if (org.created) addCreatedId(createdIds, "Organization", org.id);

  let portfolioCompanyId: string | null = null;
  if (fields.portfolioCompanyId) {
    const portfolioCompany = await resolveOrCreateOrganization(workspaceId, userId, fields.portfolioCompanyId);
    portfolioCompanyId = portfolioCompany.id;
    if (portfolioCompany.created) addCreatedId(createdIds, "Organization", portfolioCompany.id);
  }

  const existingMatches = duplicateChoice === "create" ? [] : await findMandateDuplicates(workspaceId, { hiringOrganizationId: org.id, title: fields.title ?? "" });
  const existing = existingMatches[0];

  const ownerId = (fields.ownerId ? await matchOwner(workspaceId, fields.ownerId) : null) ?? userId;
  const hiringManagerPersonId = fields.hiringManagerPersonId ? await findPersonByName(workspaceId, fields.hiringManagerPersonId) : null;
  const internalTalentPersonId = fields.internalTalentPersonId ? await findPersonByName(workspaceId, fields.internalTalentPersonId) : null;

  if (existing && duplicateChoice !== "create") {
    if (duplicateChoice === "skip") return { result: "skipped" };
    const current = await prisma.mandate.findUniqueOrThrow({ where: { id: existing.id } });
    const patch = mergeOnlyEmpty(current as unknown as Record<string, unknown>, {
      portfolioCompanyId: portfolioCompanyId || undefined,
      source: (fields.source as any) || undefined,
      priority: (fields.priority as any) || undefined,
      confidentiality: (fields.confidentiality as any) || undefined,
      hiringManagerPersonId: hiringManagerPersonId || undefined,
      internalTalentPersonId: internalTalentPersonId || undefined,
      seniority: (fields.seniority as any) || undefined,
      employmentType: (fields.employmentType as any) || undefined,
      city: fields.city || undefined,
      countryCode: fields.countryCode?.toUpperCase() || undefined,
      workArrangement: (fields.workArrangement as any) || undefined,
      roleSummary: fields.roleSummary || undefined,
      businessContext: fields.businessContext || undefined,
      requiredExperience: fields.requiredExperience || undefined,
      minBaseAmount: fields.minBaseAmount ? Number(fields.minBaseAmount) : undefined,
      maxBaseAmount: fields.maxBaseAmount ? Number(fields.maxBaseAmount) : undefined,
      baseCurrency: fields.baseCurrency || undefined,
      engagementModel: (fields.engagementModel as any) || undefined,
      feeType: (fields.feeType as any) || undefined,
      feePercentage: fields.feePercentage ? Number(fields.feePercentage) : undefined,
      targetShortlistDate: fields.targetShortlistDate ? new Date(fields.targetShortlistDate) : undefined,
      targetCompletionDate: fields.targetCompletionDate ? new Date(fields.targetCompletionDate) : undefined,
    });
    await prisma.mandate.update({ where: { id: existing.id }, data: patch as any });
    await applyTags(workspaceId, "mandate", existing.id, tagValues);
    await applyNote(workspaceId, "mandate", existing.id, userId, noteEntries);
    return { result: "merged" };
  }

  const reference = await generateMandateReference(workspaceId);
  const created = await prisma.mandate.create({
    data: {
      workspaceId,
      reference,
      title: fields.title ?? "",
      hiringOrganizationId: org.id,
      portfolioCompanyId,
      source: (fields.source as any) || "DIRECT_CLIENT",
      priority: (fields.priority as any) || "NORMAL",
      confidentiality: (fields.confidentiality as any) || "OPEN",
      ownerId,
      hiringManagerPersonId,
      internalTalentPersonId,
      seniority: (fields.seniority as any) || null,
      employmentType: (fields.employmentType as any) || "PERMANENT",
      numberOfHires: fields.numberOfHires ? Number(fields.numberOfHires) : 1,
      city: fields.city || null,
      countryCode: fields.countryCode?.toUpperCase() || null,
      workArrangement: (fields.workArrangement as any) || null,
      roleSummary: fields.roleSummary || null,
      businessContext: fields.businessContext || null,
      requiredExperience: fields.requiredExperience || null,
      minBaseAmount: fields.minBaseAmount ? Number(fields.minBaseAmount) : null,
      maxBaseAmount: fields.maxBaseAmount ? Number(fields.maxBaseAmount) : null,
      baseCurrency: fields.baseCurrency || null,
      engagementModel: (fields.engagementModel as any) || "RETAINED",
      feeType: (fields.feeType as any) || "PERCENTAGE_OF_BASE",
      feePercentage: fields.feePercentage ? Number(fields.feePercentage) : null,
      targetShortlistDate: fields.targetShortlistDate ? new Date(fields.targetShortlistDate) : null,
      targetCompletionDate: fields.targetCompletionDate ? new Date(fields.targetCompletionDate) : null,
      createdById: userId,
    },
  });
  addCreatedId(createdIds, "Mandate", created.id);
  await applyTags(workspaceId, "mandate", created.id, tagValues);
  await applyNote(workspaceId, "mandate", created.id, userId, noteEntries);
  return { result: "created" };
}

/** Processes one chunk of (already-validated, already-filtered) rows and mutates `createdIds` in place with exactly what this call created. */
export async function runImportChunk(
  workspaceId: string,
  userId: string,
  entityType: ImportEntityTypeKey,
  mapping: ColumnMapping,
  rows: { rowIndex: number; raw: Record<string, string> }[],
  duplicateChoices: Record<number, DuplicateChoice>,
  overrides: Record<number, Record<string, string>>,
  createdIds: CreatedIdsBucket,
): Promise<{ successCount: number; errorCount: number }> {
  let successCount = 0;
  let errorCount = 0;

  for (const row of rows) {
    const mapped = mapRawRow(mapping, row.raw, overrides[row.rowIndex]);
    const { values, errors } = coerceRow(entityType, mapped.fields);
    if (errors.length > 0) {
      errorCount++;
      continue;
    }

    // coerceRow's select-kind values are the canonical enum key (e.g. "HIGH"
    // for raw text "High"); process*() below still take raw strings and cast
    // enums with `as any`, so swap in the resolved value here rather than the
    // free text the user typed or a template's Allowed values sheet shows.
    for (const field of fieldsFor(entityType)) {
      if (field.kind === "select") {
        const resolved = values[field.key]?.value;
        if (typeof resolved === "string") mapped.fields[field.key] = resolved;
      }
    }

    try {
      const choice = duplicateChoices[row.rowIndex];
      let outcome: ProcessedRowOutcome;
      if (entityType === "PERSON") outcome = await processPerson(workspaceId, userId, mapped.fields, mapped.tagValues, mapped.noteEntries, choice, createdIds);
      else if (entityType === "ORGANIZATION") outcome = await processOrganization(workspaceId, userId, mapped.fields, mapped.tagValues, mapped.noteEntries, choice, createdIds);
      else if (entityType === "OPPORTUNITY") outcome = await processOpportunity(workspaceId, userId, mapped.fields, mapped.tagValues, mapped.noteEntries, choice, createdIds);
      else outcome = await processMandate(workspaceId, userId, mapped.fields, mapped.tagValues, mapped.noteEntries, choice, createdIds);

      if (outcome.result === "error") errorCount++;
      else successCount++;
    } catch {
      errorCount++;
    }
  }

  return { successCount, errorCount };
}
