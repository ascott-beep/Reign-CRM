import {
  PersonRelationshipStatus,
  Seniority,
  RoleAtFirm,
  ContactRelationship,
  DecisionRole,
  CandidateLookingStatus,
  EquityType,
  OrganizationType,
  OrganizationStatus,
  AccountPriority,
  PortfolioClassification,
  OpportunityType,
  OpportunityStage,
  OpportunitySource,
  EmploymentType,
  MandateSource,
  MandatePriority,
  MandateConfidentiality,
  WorkArrangement,
  EngagementModel,
  FeeType,
} from "@prisma/client";
import { label } from "@/lib/labels";
import type { ImportEntityTypeKey } from "@/lib/import/types";

export type ImportFieldKind =
  | "text"
  | "long_text"
  | "email"
  | "phone"
  | "url"
  | "number"
  | "date"
  | "boolean"
  | "select"
  | "organization"
  | "user"
  | "person";

export type ImportFieldOption = { value: string; label: string };

export type ImportFieldDef = {
  /** Matches the real create form's field name where one exists (e.g. Person.currentTitle). */
  key: string;
  /** Shown in the field picker -- taken from the real create form's own <Label>, not invented. */
  label: string;
  kind: ImportFieldKind;
  options?: ImportFieldOption[];
  required?: boolean;
};

function enumOptions(values: readonly string[]): ImportFieldOption[] {
  return values.map((v) => ({ value: v, label: label(v) }));
}

const PERSON_FIELDS: ImportFieldDef[] = [
  { key: "firstName", label: "First name", kind: "text", required: true },
  { key: "lastName", label: "Last name", kind: "text", required: true },
  { key: "preferredName", label: "Preferred name", kind: "text" },
  { key: "pronouns", label: "Pronouns", kind: "text" },
  { key: "primaryEmail", label: "Email", kind: "email" },
  { key: "secondaryEmail", label: "Secondary email", kind: "email" },
  { key: "primaryPhone", label: "Mobile", kind: "phone" },
  { key: "linkedinUrl", label: "LinkedIn", kind: "url" },
  { key: "city", label: "City", kind: "text" },
  { key: "region", label: "Region", kind: "text" },
  { key: "countryCode", label: "Location", kind: "text" },
  { key: "personCategory", label: "Type", kind: "select", options: enumOptions(["CANDIDATE", "CLIENT_CONTACT", "OTHER"]) },
  { key: "currentTitle", label: "Current title", kind: "text" },
  { key: "currentOrganizationOverrideId", label: "Current company", kind: "organization" },
  { key: "seniority", label: "Seniority", kind: "select", options: enumOptions(Object.values(Seniority)) },
  { key: "relationshipStatus", label: "Status", kind: "select", options: enumOptions(Object.values(PersonRelationshipStatus)) },
  { key: "relationshipOwnerId", label: "Owner", kind: "user" },
  { key: "source", label: "Source", kind: "text" },
  { key: "sourceUrl", label: "Source URL", kind: "url" },
  { key: "summary", label: "Summary", kind: "long_text" },
  { key: "doNotContact", label: "Do not contact", kind: "boolean" },
  { key: "roleAtFirm", label: "Role at the firm", kind: "select", options: enumOptions(Object.values(RoleAtFirm)) },
  { key: "contactRelationship", label: "Relationship", kind: "select", options: enumOptions(Object.values(ContactRelationship)) },
  { key: "decisionRole", label: "Decision role", kind: "select", options: enumOptions(Object.values(DecisionRole)) },
  { key: "currentBaseAmount", label: "Base salary", kind: "number" },
  { key: "currentBaseCurrency", label: "Base currency", kind: "text" },
  { key: "noticePeriodValue", label: "Notice period", kind: "number" },
  { key: "noticePeriodUnit", label: "Notice period unit", kind: "text" },
  { key: "lookingStatus", label: "Looking status", kind: "select", options: enumOptions(Object.values(CandidateLookingStatus)) },
  { key: "equityType", label: "Equity", kind: "select", options: enumOptions(Object.values(EquityType)) },
  { key: "peBackedRolesCount", label: "PE backed roles", kind: "number" },
  { key: "exitsDelivered", label: "Exits delivered", kind: "number" },
];

const ORGANIZATION_FIELDS: ImportFieldDef[] = [
  { key: "name", label: "Name", kind: "text", required: true },
  { key: "type", label: "Type", kind: "select", options: enumOptions(Object.values(OrganizationType)), required: true },
  { key: "status", label: "Status", kind: "select", options: enumOptions(Object.values(OrganizationStatus)) },
  { key: "website", label: "Website", kind: "url" },
  { key: "linkedinUrl", label: "LinkedIn", kind: "url" },
  { key: "hqCity", label: "City", kind: "text" },
  { key: "hqRegion", label: "Region", kind: "text" },
  { key: "hqCountryCode", label: "Headquarters", kind: "text" },
  { key: "employeeCountMin", label: "Employees (min)", kind: "number" },
  { key: "employeeCountMax", label: "Employees (max)", kind: "number" },
  { key: "description", label: "Description", kind: "long_text" },
  { key: "internalSummary", label: "Notes", kind: "long_text" },
  { key: "accountPriority", label: "Priority", kind: "select", options: enumOptions(Object.values(AccountPriority)) },
  { key: "relationshipOwnerId", label: "Owner", kind: "user" },
  { key: "source", label: "Source", kind: "text" },
  { key: "sourceUrl", label: "Source URL", kind: "url" },
  { key: "aumAmount", label: "Assets under management", kind: "number" },
  { key: "aumCurrency", label: "AUM currency", kind: "text" },
  { key: "currentFundName", label: "Current fund", kind: "text" },
  { key: "fundSizeAmount", label: "Fund size", kind: "number" },
  { key: "fundSizeCurrency", label: "Fund size currency", kind: "text" },
  { key: "fundVintageYear", label: "Vintage", kind: "number" },
  { key: "portfolioClassification", label: "Portfolio classification", kind: "select", options: enumOptions(Object.values(PortfolioClassification)) },
  { key: "businessModelSummary", label: "Business model", kind: "long_text" },
  { key: "investmentThesisSummary", label: "Investment thesis", kind: "long_text" },
  { key: "revenueAmount", label: "Revenue", kind: "number" },
  { key: "revenueCurrency", label: "Revenue currency", kind: "text" },
  { key: "ebitdaAmount", label: "EBITDA", kind: "number" },
  { key: "ebitdaCurrency", label: "EBITDA currency", kind: "text" },
  { key: "likelyExitWindow", label: "Expected exit", kind: "text" },
];

const OPPORTUNITY_FIELDS: ImportFieldDef[] = [
  { key: "hiringOrganizationId", label: "Client", kind: "organization", required: true },
  { key: "portfolioCompanyId", label: "Portfolio company", kind: "organization" },
  { key: "potentialRoleTitle", label: "Role", kind: "text" },
  { key: "name", label: "Name", kind: "text" },
  { key: "leadContactPersonId", label: "Client contact", kind: "person" },
  { key: "type", label: "Opportunity type", kind: "select", options: enumOptions(Object.values(OpportunityType)) },
  { key: "stage", label: "Stage", kind: "select", options: enumOptions(Object.values(OpportunityStage)) },
  { key: "source", label: "Source", kind: "select", options: enumOptions(Object.values(OpportunitySource)) },
  { key: "employmentType", label: "Employment type", kind: "select", options: enumOptions(Object.values(EmploymentType)) },
  { key: "ownerId", label: "Owner", kind: "user" },
  { key: "estimatedFeeAmount", label: "Estimated fee", kind: "number" },
  { key: "estimatedFeeCurrency", label: "Fee currency", kind: "text" },
  { key: "expectedDecisionDate", label: "Expected close", kind: "date" },
  { key: "nextStepSummary", label: "Notes on next step", kind: "long_text" },
  { key: "notes", label: "Notes", kind: "long_text" },
];

const MANDATE_FIELDS: ImportFieldDef[] = [
  { key: "title", label: "Title", kind: "text", required: true },
  { key: "hiringOrganizationId", label: "Client", kind: "organization", required: true },
  { key: "portfolioCompanyId", label: "Portfolio company", kind: "organization" },
  { key: "source", label: "Source", kind: "select", options: enumOptions(Object.values(MandateSource)) },
  { key: "priority", label: "Priority", kind: "select", options: enumOptions(Object.values(MandatePriority)) },
  { key: "confidentiality", label: "Confidentiality", kind: "select", options: enumOptions(Object.values(MandateConfidentiality)) },
  { key: "ownerId", label: "Owner", kind: "user" },
  { key: "hiringManagerPersonId", label: "Hiring manager", kind: "person" },
  { key: "internalTalentPersonId", label: "Internal talent / HR contact", kind: "person" },
  { key: "seniority", label: "Seniority", kind: "select", options: enumOptions(Object.values(Seniority)) },
  { key: "employmentType", label: "Employment type", kind: "select", options: enumOptions(Object.values(EmploymentType)) },
  { key: "numberOfHires", label: "Number of hires", kind: "number" },
  { key: "city", label: "City", kind: "text" },
  { key: "countryCode", label: "Location", kind: "text" },
  { key: "workArrangement", label: "Work arrangement", kind: "select", options: enumOptions(Object.values(WorkArrangement)) },
  { key: "roleSummary", label: "Role summary", kind: "long_text" },
  { key: "businessContext", label: "Business context", kind: "long_text" },
  { key: "requiredExperience", label: "Required experience", kind: "long_text" },
  { key: "minBaseAmount", label: "Min base", kind: "number" },
  { key: "maxBaseAmount", label: "Max base", kind: "number" },
  { key: "baseCurrency", label: "Base currency", kind: "text" },
  { key: "engagementModel", label: "Engagement model", kind: "select", options: enumOptions(Object.values(EngagementModel)) },
  { key: "feeType", label: "Fee type", kind: "select", options: enumOptions(Object.values(FeeType)) },
  { key: "feePercentage", label: "Fee %", kind: "number" },
  { key: "targetShortlistDate", label: "Target shortlist date", kind: "date" },
  { key: "targetCompletionDate", label: "Target completion date", kind: "date" },
];

export const IMPORT_FIELDS: Record<ImportEntityTypeKey, ImportFieldDef[]> = {
  PERSON: PERSON_FIELDS,
  ORGANIZATION: ORGANIZATION_FIELDS,
  OPPORTUNITY: OPPORTUNITY_FIELDS,
  MANDATE: MANDATE_FIELDS,
};

export const ENTITY_LABELS: Record<ImportEntityTypeKey, { singular: string; plural: string }> = {
  PERSON: { singular: "person", plural: "people" },
  ORGANIZATION: { singular: "organisation", plural: "organisations" },
  OPPORTUNITY: { singular: "opportunity", plural: "opportunities" },
  MANDATE: { singular: "mandate", plural: "mandates" },
};

/** The three special choices always offered in the field picker, besides every real form field. */
export const SPECIAL_FIELDS = {
  TAG: "__add_as_tag",
  NOTE: "__add_to_notes",
  SKIP: "__dont_import",
} as const;

export function fieldsFor(entityType: ImportEntityTypeKey): ImportFieldDef[] {
  return IMPORT_FIELDS[entityType];
}

export function findField(entityType: ImportEntityTypeKey, key: string): ImportFieldDef | undefined {
  return IMPORT_FIELDS[entityType].find((f) => f.key === key);
}
