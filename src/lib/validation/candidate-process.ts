import { z } from "zod";

const emptyToUndefined = (v: unknown) => (v === "" ? undefined : v);

export const CANDIDATE_PROCESS_STAGE_ORDER = [
  "SOURCED",
  "LONGLISTED",
  "CONTACT_REQUIRED",
  "CONTACTED",
  "INTERESTED",
  "QUALIFIED",
  "SUBMITTED",
  "CLIENT_REVIEW",
  "FIRST_INTERVIEW",
  "FURTHER_INTERVIEW",
  "FINAL_INTERVIEW",
  "OFFER",
  "PLACED",
];
export const CANDIDATE_PROCESS_TERMINAL_STAGES = ["ON_HOLD", "REJECTED", "WITHDRAWN"];
export const CANDIDATE_PROCESS_BOARD_STAGES = [...CANDIDATE_PROCESS_STAGE_ORDER, ...CANDIDATE_PROCESS_TERMINAL_STAGES];

export const addCandidateToMandateSchema = z.object({
  mandateId: z.string().min(1),
  candidatePersonId: z.preprocess(emptyToUndefined, z.string().optional()),
  newCandidateFirstName: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  newCandidateLastName: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  newCandidateEmail: z.preprocess(emptyToUndefined, z.string().trim().toLowerCase().email().optional()),
  source: z.string().default("OTHER"),
  // d02 "Add a candidate to this search"
  startAt: z.enum(["SOURCED", "CONTACT_REQUIRED"]).default("SOURCED"),
  fit: z.preprocess(emptyToUndefined, z.string().optional()),
  note: z.preprocess(emptyToUndefined, z.string().trim().max(1000).optional()),
});

export const processStageChangeSchema = z.object({
  candidateProcessId: z.string().min(1),
  toStage: z.string().min(1),
  rejectionReason: z.preprocess(emptyToUndefined, z.string().optional()),
  rejectionExplanation: z.preprocess(emptyToUndefined, z.string().trim().max(1000).optional()),
  withdrawalReason: z.preprocess(emptyToUndefined, z.string().optional()),
  withdrawalExplanation: z.preprocess(emptyToUndefined, z.string().trim().max(1000).optional()),
  // d04 "Take candidate off search" — who made the call (Client / Candidate / Reign).
  exitDecidedBy: z.preprocess(emptyToUndefined, z.string().optional()),
  notes: z.preprocess(emptyToUndefined, z.string().trim().max(1000).optional()),
});

/** d03 "Mark search as filled". */
export const markSearchFilledSchema = z.object({
  mandateId: z.string().min(1),
  candidateProcessId: z.string().min(1),
  placementDate: z.coerce.date(),
  startDate: z.preprocess(emptyToUndefined, z.coerce.date().optional()),
  agreedBaseAmount: z.preprocess(emptyToUndefined, z.coerce.number().min(0).optional().nullable()),
  agreedBaseCurrency: z.preprocess(emptyToUndefined, z.string().trim().length(3).optional()),
  notifyOthers: z.preprocess((v) => v === "true" || v === "on" || v === true, z.boolean()).default(true),
});

export const processAssessmentSchema = z.object({
  candidateProcessId: z.string().min(1),
  // Round 11 Pack C (C9): scale moved from 1-5 to 1-10 (the migration doubled every existing
  // value so it keeps its meaning). The six fixed scores below are no longer shown or edited
  // anywhere -- the mandate's own criteria (CandidateCriterionScore) replace them -- but the
  // columns and this validation stay, since nothing calling this schema should ever send a
  // value outside the column's real range.
  overallScore: z.coerce.number().int().min(1).max(10).optional().nullable(),
  functionalFitScore: z.coerce.number().int().min(1).max(10).optional().nullable(),
  peExperienceScore: z.coerce.number().int().min(1).max(10).optional().nullable(),
  sectorFitScore: z.coerce.number().int().min(1).max(10).optional().nullable(),
  motivationScore: z.coerce.number().int().min(1).max(10).optional().nullable(),
  compensationFitScore: z.coerce.number().int().min(1).max(10).optional().nullable(),
  locationFitScore: z.coerce.number().int().min(1).max(10).optional().nullable(),
  assessmentSummary: z.preprocess(emptyToUndefined, z.string().trim().max(4000).optional()),
  risksConcerns: z.preprocess(emptyToUndefined, z.string().trim().max(2000).optional()),
  clientFeedback: z.preprocess(emptyToUndefined, z.string().trim().max(2000).optional()),
});

/** Round 11 Pack C (C9 item 8): one mandate criterion's manually edited score on a candidate's process. */
export const criterionScoreSchema = z.object({
  candidateProcessId: z.string().min(1),
  criterionId: z.string().min(1),
  score: z.coerce.number().int().min(1).max(10),
  evidence: z.preprocess(emptyToUndefined, z.string().trim().max(2000).optional().default("")),
});

export const interviewFormSchema = z.object({
  candidateProcessId: z.string().min(1),
  type: z.string().min(1),
  roundNumber: z.coerce.number().int().min(1).default(1),
  scheduledStart: z.coerce.date(),
  scheduledEnd: z.preprocess(emptyToUndefined, z.coerce.date().optional()),
  locationOrLink: z.preprocess(emptyToUndefined, z.string().trim().max(300).optional()),
  preparationNotes: z.preprocess(emptyToUndefined, z.string().trim().max(2000).optional()),
});

export const interviewOutcomeSchema = z.object({
  interviewId: z.string().min(1),
  outcome: z.string().min(1),
  candidateFeedback: z.preprocess(emptyToUndefined, z.string().trim().max(2000).optional()),
  clientFeedback: z.preprocess(emptyToUndefined, z.string().trim().max(2000).optional()),
  internalNotes: z.preprocess(emptyToUndefined, z.string().trim().max(2000).optional()),
});

export const offerFormSchema = z.object({
  candidateProcessId: z.string().min(1),
  status: z.string().default("PLANNED"),
  offerDate: z.preprocess(emptyToUndefined, z.coerce.date().optional()),
  expiryDate: z.preprocess(emptyToUndefined, z.coerce.date().optional()),
  baseAmount: z.preprocess(emptyToUndefined, z.coerce.number().min(0).optional().nullable()),
  baseCurrency: z.preprocess(emptyToUndefined, z.string().trim().length(3).optional()),
  bonusPercentage: z.preprocess(emptyToUndefined, z.coerce.number().min(0).optional().nullable()),
  proposedStartDate: z.preprocess(emptyToUndefined, z.coerce.date().optional()),
  notes: z.preprocess(emptyToUndefined, z.string().trim().max(2000).optional()),
});

export const placementFormSchema = z.object({
  candidateProcessId: z.string().min(1),
  acceptedOfferId: z.preprocess(emptyToUndefined, z.string().optional()),
  placementDate: z.coerce.date(),
  startDate: z.preprocess(emptyToUndefined, z.coerce.date().optional()),
  employmentType: z.string().min(1),
  agreedBaseAmount: z.preprocess(emptyToUndefined, z.coerce.number().min(0).optional().nullable()),
  agreedBaseCurrency: z.preprocess(emptyToUndefined, z.string().trim().length(3).optional()),
  feeAmount: z.preprocess(emptyToUndefined, z.coerce.number().min(0).optional().nullable()),
  feeCurrency: z.preprocess(emptyToUndefined, z.string().trim().length(3).optional()),
  guaranteeMonths: z.preprocess(emptyToUndefined, z.coerce.number().int().min(0).optional().nullable()),
});
