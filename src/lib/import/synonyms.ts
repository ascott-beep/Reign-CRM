import type { ImportEntityTypeKey } from "@/lib/import/types";

/**
 * Extra header names that should match a given Atlas field even though
 * they don't match its key or its picker label. Covers the brief's own
 * examples (Organization -> Current company, Job title -> Current role,
 * Phone -> Mobile) plus the column names Pipedrive's own CSV export uses
 * where those differ from a human-typed header (Pipedrive calls the
 * client "Organization", the role "Title", the fee "Value", and so on).
 *
 * Deliberately NOT listed: "Label"/"Labels" for Person.personCategory --
 * Pipedrive's own tag/label export column is exactly the kind of thing
 * that should fall through to "Choose a field" so the user can pick
 * "Add as a tag" instead (see R8Import2's own screenshot).
 */
const SYNONYMS: Record<ImportEntityTypeKey, Record<string, string[]>> = {
  PERSON: {
    firstName: ["first name", "given name", "forename"],
    lastName: ["last name", "surname", "family name"],
    primaryEmail: ["email", "e-mail", "email address", "work email", "person email"],
    secondaryEmail: ["secondary email", "personal email", "alt email", "other email"],
    primaryPhone: ["phone", "mobile phone", "cell", "telephone", "phone number", "mobile number"],
    linkedinUrl: ["linkedin", "linkedin url", "linkedin profile", "li url"],
    city: ["town"],
    region: ["state", "county"],
    countryCode: ["country", "country code"],
    personCategory: ["person type", "contact type", "category", "who are they"],
    currentTitle: ["job title", "title", "role", "position", "current role"],
    currentOrganizationOverrideId: ["organization", "organisation", "company", "current company", "employer", "org"],
    relationshipOwnerId: ["owner", "owner name", "assigned to", "account owner", "deal owner"],
    currentBaseAmount: ["base salary", "salary", "base"],
    noticePeriodValue: ["notice period", "notice"],
    lookingStatus: ["looking status", "availability"],
    peBackedRolesCount: ["pe backed roles", "pe roles"],
    exitsDelivered: ["exits"],
    contactRelationship: ["contact relationship"],
    decisionRole: ["decision role", "decision maker"],
    roleAtFirm: ["role at firm", "firm role"],
  },
  ORGANIZATION: {
    name: ["organization", "organisation", "company", "company name", "account name"],
    type: ["organization type", "organisation type", "company type"],
    website: ["url", "domain", "web"],
    hqCity: ["city"],
    hqRegion: ["state", "county"],
    hqCountryCode: ["country", "headquarters", "hq country", "location"],
    accountPriority: ["priority"],
    relationshipOwnerId: ["owner", "owner name", "account owner"],
    aumAmount: ["aum", "assets under management"],
    currentFundName: ["fund", "fund name"],
    revenueAmount: ["revenue"],
    ebitdaAmount: ["ebitda"],
    linkedinUrl: ["linkedin", "linkedin url"],
  },
  OPPORTUNITY: {
    hiringOrganizationId: ["organization", "organisation", "company", "client", "account"],
    potentialRoleTitle: ["role", "job title", "position", "deal title"],
    name: ["deal name", "deal title", "opportunity name"],
    leadContactPersonId: ["person", "contact", "client contact"],
    estimatedFeeAmount: ["value", "deal value", "fee"],
    estimatedFeeCurrency: ["currency"],
    expectedDecisionDate: ["expected close date", "close date", "expected close"],
    stage: ["pipeline stage", "deal stage"],
    ownerId: ["owner", "deal owner", "owner name"],
    source: ["lead source"],
  },
  MANDATE: {
    title: ["role", "job title", "mandate title"],
    hiringOrganizationId: ["organization", "organisation", "company", "client"],
    ownerId: ["owner", "owner name"],
    employmentType: ["contract type"],
    numberOfHires: ["headcount", "hires"],
    city: ["location"],
    engagementModel: ["engagement"],
    feePercentage: ["fee %", "fee"],
    minBaseAmount: ["min base", "minimum salary", "salary min"],
    maxBaseAmount: ["max base", "maximum salary", "salary max"],
  },
};

export function synonymsFor(entityType: ImportEntityTypeKey, fieldKey: string): string[] {
  return SYNONYMS[entityType][fieldKey] ?? [];
}
