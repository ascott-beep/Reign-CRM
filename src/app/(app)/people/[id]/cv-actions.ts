"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUser, canMutate, canUploadDocuments, PermissionError } from "@/lib/permissions";
import { isAiConfigured } from "@/lib/ai-config";
import { extractCvFields } from "@/lib/cv-extraction";
import { readFileFromStorage, validateFile, generateStorageKey, storeFile } from "@/lib/storage";
import { label } from "@/lib/labels";

/**
 * Round 8 Part D "Details from CV" -- one row per candidate-profile field
 * the CV extraction found a value for. `key` identifies which Person/
 * CandidateProfile target applyCvDetailsAction writes to; `same` rows have
 * no checkbox in the dialog and are never written.
 */
export type CvDetailRow = {
  key: string;
  label: string;
  now: string;
  fromCv: string;
  same: boolean;
};

export type CvDetailsResult = {
  documentId: string;
  rows: CvDetailRow[];
};

function normaliseForCompare(v: string): string {
  return v
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/$/, "");
}

function sameText(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  return normaliseForCompare(a) === normaliseForCompare(b);
}

function sameSet(a: string[], b: string[]): boolean {
  const na = [...new Set(a.map((x) => normaliseForCompare(x)))].sort();
  const nb = [...new Set(b.map((x) => normaliseForCompare(x)))].sort();
  return na.length > 0 && na.length === nb.length && na.every((v, i) => v === nb[i]);
}

const DEAL_KEYWORDS: { enumValue: string; keywords: string[] }[] = [
  { enumValue: "BUY_AND_BUILD", keywords: ["buy and build", "buy-and-build", "buy & build"] },
  { enumValue: "CARVE_OUT", keywords: ["carve out", "carve-out", "carveout"] },
  { enumValue: "REFINANCING", keywords: ["refinanc"] },
  { enumValue: "EXIT_OR_SALE", keywords: ["exit", "sale", "disposal"] },
  { enumValue: "IPO", keywords: ["ipo", "flotation", "listing"] },
  { enumValue: "TURNAROUND", keywords: ["turnaround"] },
  { enumValue: "INTEGRATION", keywords: ["integrat"] },
];

function matchDealEnum(text: string): string | null {
  const t = text.toLowerCase();
  for (const d of DEAL_KEYWORDS) {
    if (d.keywords.some((k) => t.includes(k))) return d.enumValue;
  }
  return null;
}

function currentRoleNow(person: { headlineOverride: string | null; employmentHistories: { jobTitle: string }[] }): string | null {
  return person.employmentHistories[0]?.jobTitle || person.headlineOverride?.split(",")[0]?.trim() || null;
}

/**
 * Loads the candidate's current CV, runs the one CV-extraction AI helper
 * against it and diffs the result against the record's current values.
 * Only ever called when `isAiConfigured()` -- the CV card and tab never
 * reach this when the key isn't set.
 */
export async function getCvDetailsDiffAction(personId: string): Promise<CvDetailsResult | null> {
  const user = await requireUser();
  if (!isAiConfigured()) throw new Error("AI is not configured for this workspace yet.");

  const person = await prisma.person.findFirst({
    where: { id: personId, workspaceId: user.workspaceId },
    include: {
      candidateProfile: { include: { sectorExperience: { include: { sector: true } } } },
      employmentHistories: { orderBy: { startDate: "desc" }, take: 1, select: { jobTitle: true, employerNameFallback: true, organization: { select: { name: true } } } },
      currentOrganizationOverride: { select: { name: true } },
    },
  });
  if (!person) throw new Error("Candidate not found.");

  const cvLink = await prisma.documentPerson.findFirst({
    where: { personId, document: { category: "CV", isCurrentVersion: true } },
    include: { document: true },
    orderBy: { document: { versionNumber: "desc" } },
  });
  if (!cvLink) return null;
  const doc = cvLink.document;
  if (doc.mimeType !== "application/pdf") return null;

  const buffer = await readFileFromStorage(doc.storageKey).catch(() => null);
  if (!buffer) return null;

  const extracted = await extractCvFields({ buffer, mimeType: doc.mimeType, filename: doc.originalFilename });

  const profile = person.candidateProfile;
  const rows: CvDetailRow[] = [];

  function push(key: string, rowLabel: string, now: string | null, fromCv: string | null, same: boolean) {
    if (!fromCv) return; // "one row per field the CV has a value for"
    rows.push({ key, label: rowLabel, now: now || "Empty", fromCv, same });
  }

  push("currentRole", "Current role", currentRoleNow(person), extracted.currentRole, sameText(currentRoleNow(person), extracted.currentRole));
  push("email", "Email", person.primaryEmail, extracted.email, sameText(person.primaryEmail, extracted.email));
  push("mobile", "Mobile", person.primaryPhone, extracted.mobile, sameText(person.primaryPhone, extracted.mobile));
  push("linkedin", "LinkedIn", person.linkedinUrl, extracted.linkedin, sameText(person.linkedinUrl, extracted.linkedin));
  push("location", "Location", person.city, extracted.location, sameText(person.city, extracted.location));

  const sectorsNow = profile?.sectorExperience.map((s) => s.sector.name) ?? [];
  if (extracted.sectors.length > 0) {
    push("sectors", "Sectors", sectorsNow.length ? sectorsNow.join(", ") : null, extracted.sectors.join(", "), sameSet(sectorsNow, extracted.sectors));
  }

  push(
    "peBackedRolesCount",
    "PE-backed roles",
    profile?.peBackedRolesCount != null ? String(profile.peBackedRolesCount) : null,
    extracted.peBackedRolesCount != null ? String(extracted.peBackedRolesCount) : null,
    profile?.peBackedRolesCount != null && profile.peBackedRolesCount === extracted.peBackedRolesCount,
  );
  push(
    "exitsDelivered",
    "Exits",
    profile?.exitsDelivered != null ? String(profile.exitsDelivered) : null,
    extracted.exitsDelivered != null ? String(extracted.exitsDelivered) : null,
    profile?.exitsDelivered != null && profile.exitsDelivered === extracted.exitsDelivered,
  );

  const dealsNowLabels = (profile?.dealExperience ?? []).map((d) => label(d));
  if (extracted.deals.length > 0) {
    push("deals", "Deals", dealsNowLabels.length ? dealsNowLabels.join(", ") : null, extracted.deals.join(", "), sameSet(dealsNowLabels, extracted.deals));
  }

  // "Qualifications" has no dedicated column on Person/CandidateProfile (see
  // the follow-up note on this file) -- shown for information and, if
  // ticked, appended into careerSummary, so "now" is always "Empty" and it's
  // never flagged "Same".
  if (extracted.qualifications.length > 0) {
    push("qualifications", "Qualifications", null, extracted.qualifications.join(", "), false);
  }

  const languagesNow = person.languages ?? [];
  if (extracted.languages.length > 0) {
    push("languages", "Languages", languagesNow.length ? languagesNow.join(", ") : null, extracted.languages.join(", "), sameSet(languagesNow, extracted.languages));
  }

  // Company has no plain-text "current employer" column of its own -- Person
  // either overrides it with a linked Organization (currentOrganizationOverride)
  // or falls back to the latest EmploymentHistory row's organisation. Applying a
  // ticked value here only works when the CV's company name matches an existing
  // Organization record (see applyCvDetailsAction) -- when it doesn't, the row is
  // still shown for information but can't be ticked, which the "company_unmapped"
  // key below (treated the same as `same` in the dialog) makes explicit.
  // Round 8 fixes: a company with no Organization record of its own is
  // stored as employerNameFallback (free text) -- ignoring it here is why
  // "Now" showed "Empty" for a real current employer, same fallback
  // people/[id]/page.tsx's own currentCompany() already uses.
  const companyNow = person.currentOrganizationOverride?.name ?? person.employmentHistories[0]?.organization?.name ?? person.employmentHistories[0]?.employerNameFallback ?? null;
  if (extracted.company) {
    const matchedOrg = await prisma.organization.findFirst({
      where: { workspaceId: user.workspaceId, archivedAt: null, name: { equals: extracted.company, mode: "insensitive" } },
      select: { id: true, name: true },
    });
    const same = sameText(companyNow, extracted.company);
    rows.splice(1, 0, { key: matchedOrg ? "company" : "company_unmapped", label: "Company", now: companyNow || "Empty", fromCv: extracted.company, same: same || !matchedOrg });
  }

  return { documentId: doc.id, rows };
}

export type ApplyCvSelection = { key: string; value: string }[];

/**
 * Writes only the ticked rows (brief: "Nothing is overwritten unless it's
 * ticked"). `selection` is the edited key/value pairs the dialog sends --
 * the dialog lets the user edit a "From CV" value before saving, so the
 * server trusts whatever text it's given per field rather than re-deriving
 * it, except where a field needs to be resolved against existing taxonomy
 * (sectors, deals) to be written at all.
 */
export async function applyCvDetailsAction(personId: string, selection: ApplyCvSelection) {
  const user = await requireUser();
  if (!canMutate(user.role)) throw new PermissionError();

  const person = await prisma.person.findFirst({ where: { id: personId, workspaceId: user.workspaceId } });
  if (!person) throw new Error("Candidate not found.");

  const by = (key: string) => selection.find((s) => s.key === key)?.value;

  const personUpdate: Record<string, unknown> = {};
  if (by("currentRole") !== undefined) personUpdate.headlineOverride = by("currentRole");
  if (by("email") !== undefined) personUpdate.primaryEmail = by("email");
  if (by("mobile") !== undefined) personUpdate.primaryPhone = by("mobile");
  if (by("linkedin") !== undefined) personUpdate.linkedinUrl = by("linkedin");
  if (by("location") !== undefined) personUpdate.city = by("location");
  if (by("languages") !== undefined) {
    personUpdate.languages = (by("languages") ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }

  const companyName = by("company");
  if (companyName) {
    const org = await prisma.organization.findFirst({ where: { workspaceId: user.workspaceId, archivedAt: null, name: { equals: companyName, mode: "insensitive" } }, select: { id: true } });
    if (org) personUpdate.currentOrganizationOverrideId = org.id;
  }

  if (Object.keys(personUpdate).length > 0) {
    await prisma.person.update({ where: { id: personId }, data: personUpdate });
  }

  const profileUpdate: Record<string, unknown> = {};
  if (by("peBackedRolesCount") !== undefined) profileUpdate.peBackedRolesCount = Number(by("peBackedRolesCount")) || null;
  if (by("exitsDelivered") !== undefined) profileUpdate.exitsDelivered = Number(by("exitsDelivered")) || null;

  const dealsText = by("deals");
  if (dealsText !== undefined) {
    const existing = await prisma.candidateProfile.findUnique({ where: { personId }, select: { dealExperience: true } });
    const matched = dealsText
      .split(",")
      .map((d) => matchDealEnum(d.trim()))
      .filter((d): d is string => Boolean(d));
    profileUpdate.dealExperience = [...new Set([...(existing?.dealExperience ?? []), ...matched])];
  }

  const qualifications = by("qualifications");
  if (qualifications) {
    const existing = await prisma.candidateProfile.findUnique({ where: { personId }, select: { careerSummary: true } });
    const already = existing?.careerSummary?.toLowerCase().includes(qualifications.toLowerCase());
    if (!already) {
      profileUpdate.careerSummary = existing?.careerSummary ? `${existing.careerSummary}\n\nQualifications: ${qualifications}` : `Qualifications: ${qualifications}`;
    }
  }

  if (Object.keys(profileUpdate).length > 0) {
    await prisma.candidateProfile.upsert({
      where: { personId },
      update: profileUpdate,
      create: { personId, ...profileUpdate } as never,
    });
  }

  const sectorsText = by("sectors");
  if (sectorsText) {
    const profile = await prisma.candidateProfile.upsert({ where: { personId }, update: {}, create: { personId } });
    const names = sectorsText.split(",").map((s) => s.trim()).filter(Boolean);
    const sectors = await prisma.sector.findMany({ where: { workspaceId: user.workspaceId, name: { in: names, mode: "insensitive" } }, select: { id: true } });
    const existingLinks = await prisma.candidateSectorExperience.findMany({ where: { candidateProfileId: profile.id }, select: { sectorId: true } });
    const existingIds = new Set(existingLinks.map((l) => l.sectorId));
    const toAdd = sectors.filter((s) => !existingIds.has(s.id));
    if (toAdd.length > 0) {
      await prisma.candidateSectorExperience.createMany({ data: toAdd.map((s) => ({ candidateProfileId: profile.id, sectorId: s.id })) });
    }
  }

  const fieldsApplied = selection.length;
  await prisma.activity.create({
    data: {
      workspaceId: user.workspaceId,
      type: "SYSTEM_EVENT",
      summary: "Details updated from CV",
      fullNotes: `${fieldsApplied} field${fieldsApplied === 1 ? "" : "s"} updated from the uploaded CV.`,
      createdById: user.id,
      assignedOwnerId: user.id,
      people: { create: [{ personId }] },
    },
  });

  revalidatePath(`/people/${personId}`);
}

/**
 * Round 8 Part D "dropping a file anywhere on a candidate record adds it":
 * uploads the dropped file as the candidate's CV, bumping its version (see
 * nextVersionForPersonCategory in documents/actions.ts), never deleting the
 * old one.
 */
export async function uploadCvAnywhereAction(personId: string, file: File) {
  const user = await requireUser();
  if (!canUploadDocuments(user.role)) throw new PermissionError("You do not have permission to upload documents.");

  validateFile({ type: file.type, size: file.size });
  const storageKey = generateStorageKey(file.name);
  const buffer = Buffer.from(await file.arrayBuffer());
  await storeFile(storageKey, buffer, file.type);

  const document = await prisma.$transaction(async (tx) => {
    const current = await tx.document.findMany({
      where: { people: { some: { personId } }, category: "CV" },
      select: { id: true, versionNumber: true },
      orderBy: { versionNumber: "desc" },
    });
    if (current.length > 0) {
      await tx.document.updateMany({ where: { id: { in: current.map((d) => d.id) } }, data: { isCurrentVersion: false } });
    }
    return tx.document.create({
      data: {
        workspaceId: user.workspaceId,
        originalFilename: file.name,
        displayName: file.name.replace(/\.[^/.]+$/, ""),
        mimeType: file.type,
        size: file.size,
        storageKey,
        category: "CV",
        versionNumber: (current[0]?.versionNumber ?? 0) + 1,
        isCurrentVersion: true,
        uploadedById: user.id,
        people: { create: [{ personId }] },
      },
    });
  });

  revalidatePath(`/people/${personId}`);
  return document;
}
