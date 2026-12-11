import type { Prisma } from "@prisma/client";

/**
 * Round 11 Pack C (C8/C13): the shape Opportunity.briefJson and OpportunityRole.briefJson hold --
 * a brief taken on a call before the mandate exists (C8), copied onto the new mandate's own
 * fields on Convert to mandate(s) (C13 point 3). C8 is what will ever populate this field; this
 * file is the shared contract between the two so the mapping only needs writing once.
 */
export type MandateBriefJson = {
  roleSummary?: string;
  businessContext?: string;
  requiredExperience?: string;
  preferredExperience?: string;
  minBaseAmount?: number;
  maxBaseAmount?: number;
  baseCurrency?: string;
  bonusInformation?: string;
  equityInformation?: string;
  reportsTo?: string;
  city?: string;
  countryCode?: string;
  workArrangement?: Prisma.MandateCreateInput["workArrangement"];
};

/** Parses a briefJson column (or null) into the fields it maps to on Mandate -- never throws. */
export function mandateFieldsFromBriefJson(briefJson: string | null | undefined): Partial<MandateBriefJson> {
  if (!briefJson) return {};
  try {
    const parsed = JSON.parse(briefJson) as Partial<MandateBriefJson>;
    if (!parsed || typeof parsed !== "object") return {};
    return parsed;
  } catch {
    return {};
  }
}
