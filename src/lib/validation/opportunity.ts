import { z } from "zod";
import { OpportunityType, OpportunityStage, OpportunitySource, OpportunityKind, EmploymentType, TaskType } from "@prisma/client";
import { OPPORTUNITY_STAGE_PROBABILITY } from "@/lib/labels";
import { cleanDashes } from "@/lib/validation/clean-text";

const emptyToUndefined = (v: unknown) => (v === "" ? undefined : v);
const cleanAndEmpty = (v: unknown) => emptyToUndefined(cleanDashes(v));

export const CHANCE_OF_WINNING = { LOW: 25, MEDIUM: 50, HIGH: 75 } as const;

/** Round 11 Pack C (C2): "Role" display order for a company opportunity's own role rows. */
export const opportunityRoleSchema = z.object({
  title: z.preprocess(cleanAndEmpty, z.string().trim().max(200)),
  employmentType: z.preprocess(emptyToUndefined, z.nativeEnum(EmploymentType).optional()),
});

export const opportunityFormSchema = z.object({
  // Round 11 Pack C (C2): the auto Name field is gone -- the display name is worked
  // out server-side (see opportunityDisplayName in actions.ts) from kind/company/role.
  hiringOrganizationId: z.string().min(1, "Hiring organisation is required"),
  // Separate from the hiring organisation (the fund/client commissioning the search):
  // the portfolio company the role actually sits at, when that's a distinct organisation.
  portfolioCompanyId: z.preprocess(emptyToUndefined, z.string().optional()),
  kind: z.nativeEnum(OpportunityKind).default("ROLE"),
  type: z.nativeEnum(OpportunityType).default("UNKNOWN"),
  // Round 11 Pack C (C2): practices become multi-select (practice KEYs, e.g. "FINANCE",
  // resolved against the workspace's seeded PracticeArea rows the same way the old
  // singular practiceAreaId was).
  practiceAreaIds: z.array(z.string()).default([]),
  potentialRoleTitle: z.preprocess(cleanAndEmpty, z.string().trim().max(200).optional()),
  employmentType: z.preprocess(emptyToUndefined, z.nativeEnum(EmploymentType).optional()),
  // Round 11 Pack C (C2): a company opportunity's own roles, parallel arrays (title[i] goes
  // with employmentType[i]) -- FormData has no native way to submit an array of objects.
  roleTitles: z.array(z.string()).default([]),
  roleEmploymentTypes: z.array(z.string()).default([]),
  countryCode: z.preprocess(emptyToUndefined, z.string().optional()),
  city: z.preprocess(cleanAndEmpty, z.string().trim().max(120).optional()),
  source: z.nativeEnum(OpportunitySource).default("OTHER"),
  leadContactPersonId: z.preprocess(emptyToUndefined, z.string().optional()),
  ownerId: z.string().min(1),
  estimatedFeeAmount: z.preprocess(emptyToUndefined, z.coerce.number().min(0).optional().nullable()),
  estimatedFeeCurrency: z.preprocess(emptyToUndefined, z.string().trim().length(3).optional()),
  expectedDecisionDate: z.preprocess(emptyToUndefined, z.coerce.date().optional()),
  notes: z.preprocess(emptyToUndefined, z.string().trim().max(4000).optional()),
  // Round 4 screen 28 "New opportunity": stage as chips (one of the editable early
  // stages from Settings > Pipeline stages) and a short chance-of-winning band that
  // sets probabilityOverride directly, rather than free text or the stage default.
  stage: z.preprocess(emptyToUndefined, z.nativeEnum(OpportunityStage).optional()),
  chanceOfWinning: z.preprocess(emptyToUndefined, z.enum(["LOW", "MEDIUM", "HIGH"]).optional()),
  // Round 11 Pack C (C2): Next step is now a type dropdown (the title is generated
  // from it, not typed) + date + an optional note -- required on create only
  // (enforced in createOpportunityAction), same as the old firstNextStepTitle.
  firstNextStepType: z.preprocess(emptyToUndefined, z.nativeEnum(TaskType).optional()),
  firstNextStepDueDate: z.preprocess(emptyToUndefined, z.coerce.date().optional()),
  firstNextStepNote: z.preprocess(emptyToUndefined, z.string().trim().max(2000).optional()),
});

export const STAGE_ORDER: string[] = [
  "SIGNAL_IDENTIFIED",
  "CONTACT_IDENTIFIED",
  "CONTACTED",
  "DISCOVERY_ARRANGED",
  "QUALIFIED",
  "PROPOSAL_OR_TERMS",
  "WON",
  "LOST",
  "ON_HOLD",
];

/** The open, editable early stages (Settings > Pipeline stages and the new-opportunity stage chips) — Won/Lost/On hold happen via their own buttons, not a stage picker. */
export const EDITABLE_STAGES: string[] = ["SIGNAL_IDENTIFIED", "CONTACT_IDENTIFIED", "CONTACTED", "DISCOVERY_ARRANGED", "QUALIFIED", "PROPOSAL_OR_TERMS"];

/**
 * Admins can override default stage probabilities in Settings > Opportunities
 * (Workspace.opportunityStageProbabilities); pass that map in when available.
 */
export function defaultProbabilityFor(stage: string, overrides?: Record<string, number> | null) {
  return overrides?.[stage] ?? OPPORTUNITY_STAGE_PROBABILITY[stage] ?? 0;
}

export const stageChangeSchema = z.object({
  opportunityId: z.string().min(1),
  toStage: z.nativeEnum(OpportunityStage),
  lossReason: z.preprocess(emptyToUndefined, z.string().optional()),
  lossExplanation: z.preprocess(emptyToUndefined, z.string().trim().max(2000).optional()),
  // d05 "Lost reason": revisit date is not stored on the opportunity, only used to create a task.
  revisitDate: z.preprocess(emptyToUndefined, z.coerce.date().optional()),
  onHoldReason: z.preprocess(emptyToUndefined, z.string().trim().max(2000).optional()),
  // d06 "On hold": stored on the opportunity and used to create the review task.
  holdReviewDate: z.preprocess(emptyToUndefined, z.coerce.date().optional()),
  notes: z.preprocess(emptyToUndefined, z.string().trim().max(2000).optional()),
});

/** d01 "Create mandate?" — overrides on top of what's carried over from the opportunity. */
export const createMandateFromOpportunitySchema = z.object({
  opportunityId: z.string().min(1),
  title: z.string().trim().min(1),
  ownerId: z.string().min(1),
  engagementModel: z.enum(["RETAINED", "EXCLUSIVE_CONTINGENT", "CONTINGENT", "INTERIM"]),
  agreedFeeAmount: z.preprocess(emptyToUndefined, z.coerce.number().min(0).optional().nullable()),
  agreedFeeCurrency: z.string().length(3).optional(),
  minBaseAmount: z.preprocess(emptyToUndefined, z.coerce.number().min(0).optional().nullable()),
  maxBaseAmount: z.preprocess(emptyToUndefined, z.coerce.number().min(0).optional().nullable()),
  signedTerms: z.preprocess((v) => v === "true" || v === "on" || v === true, z.boolean()).default(false),
  startDate: z.coerce.date().optional().nullable(),
});

/** Round 11 Pack C (C13): Convert to mandates -- one block per ticked role on a company opportunity. */
export const convertOpportunityToMandatesSchema = z.object({
  startDate: z.preprocess(emptyToUndefined, z.coerce.date().optional().nullable()),
  roles: z
    .array(
      z.object({
        roleId: z.string().min(1),
        agreedFeeAmount: z.preprocess(emptyToUndefined, z.coerce.number().min(0).optional().nullable()),
        agreedFeeCurrency: z.preprocess(emptyToUndefined, z.string().trim().length(3).optional()),
        ownerId: z.preprocess(emptyToUndefined, z.string().optional()),
      }),
    )
    .min(1, "Tick at least one role"),
});
