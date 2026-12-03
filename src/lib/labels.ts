import { humanizeEnum } from "@/lib/utils";

/**
 * Central label overrides for enum values that shouldn't just be
 * title-cased (acronyms, ratings with descriptive suffixes, etc).
 * Anything not listed here falls back to humanizeEnum().
 */
const OVERRIDES: Record<string, string> = {
  // UserRole
  ADMIN: "Administrator",
  STANDARD: "Standard User",
  READ_ONLY: "Read Only",

  // OrganizationType
  PE_FUND: "PE Fund",
  // Round 6 Part H (I4): sentence case, used fresh on the new signal detail
  // page's Linked table -- the rest of this enum (ADVISER, LENDER, OTHER) is
  // already a single word.
  PORTFOLIO_COMPANY: "Portfolio company",
  OTHER_COMPANY: "Other company",

  // CandidateRating
  A_STRONG: "A · Strong",
  B_RELEVANT: "B · Relevant",
  C_UNQUALIFIED: "C · Unqualified",
  D_NOT_RELEVANT: "D · Not Relevant",
  NOT_RATED: "Not Rated",

  // Seniority (Round 6 P7: sentence case throughout, "C-suite" not "C-Suite")
  BOARD_OR_C_SUITE: "Board / C-suite",
  N_MINUS_1: "N-1 (direct report to C-suite)",
  DIRECTOR_OR_VP: "Director / VP",
  HEAD_OF: "Head of",
  SENIOR_MANAGER: "Senior manager",
  INDIVIDUAL_CONTRIBUTOR: "Individual contributor",
  CONSULTANT_OR_INTERIM: "Consultant / Interim",

  // Equity (Round 6 P7)
  SWEET_EQUITY: "Sweet equity",
  CO_INVEST: "Co-invest",

  // Looking status (Round 6 P7)
  ACTIVELY_LOOKING: "Actively looking",
  OPEN_TO_OFFERS: "Open to offers",
  NOT_LOOKING: "Not looking",
  PLACED_BY_US: "Placed by us",

  // Open-to and deal experience (Round 6 P9 record page — same labels the person form's PillSelects already use)
  NON_EXEC: "Non-exec",
  BUY_AND_BUILD: "Buy and build",
  CARVE_OUT: "Carve-out",
  EXIT_OR_SALE: "Exit or sale",
  IPO: "IPO",

  // Consent status / legal basis (Round 6 P9 Audit tab — sentence case, not humanizeEnum's Title Case)
  NOT_REQUESTED: "Not requested",
  NOT_REQUIRED: "Not required",
  LEGITIMATE_INTEREST: "Legitimate interest",
  LEGAL_OBLIGATION: "Legal obligation",
  NOT_SET: "Not set",

  // StakeholderRole
  DECISION_MAKER: "Decision maker",
  HIRING_MANAGER: "Hiring manager",
  BUSINESS_SPONSOR: "Business sponsor",
  INTERNAL_TALENT: "Internal talent",
  FUND_SPONSOR: "Fund sponsor",
  PROCUREMENT_OR_TERMS: "Procurement / Terms",
  HR: "HR",

  // DecisionRole
  HIRING_DECISION_MAKER: "Hiring decision maker",

  // PortfolioClassification (matching the CARVE_OUT hyphenation above)
  ADD_ON: "Add-on",

  // Status enums shared across Organisation/Person/Candidate (Round 8 Part C:
  // found via the import template's Allowed values sheet, but these were
  // already Title Case on the live Organisations/People list Status badges
  // too, which also call label() via StatusBadge)
  ACTIVE_CLIENT: "Active client",
  DO_NOT_CONTACT: "Do not contact",
  RESEARCH_ONLY: "Research only",
  OUTREACH_PLANNED: "Outreach planned",
  ACTIVE_RELATIONSHIP: "Active relationship",

  // PersonType
  TALENT_OR_HR: "Talent / HR",

  // Round 5 Part A item 13: casing fixes for activity type / source values
  FOLLOW_UP: "Follow-up",
  LINKEDIN: "LinkedIn",
  LINKEDIN_MESSAGE: "LinkedIn message",

  // Opportunity stages (Round 5 Part A item 12: sentence case, no slashes)
  SIGNAL_IDENTIFIED: "Signal identified",
  CONTACT_IDENTIFIED: "Contact identified",
  DISCOVERY_ARRANGED: "Discovery arranged",
  PROPOSAL_OR_TERMS: "Proposal and terms",

  // OpportunitySource (Round 6 Q5: "Existing Relationship" and the rest of this
  // list were Title Case via humanizeEnum's default split-and-capitalise; every
  // multi-word value gets the same sentence-case override as P7, not just the
  // one the QA note happened to screenshot)
  // Round 6 Part H (I3): CANDIDATE_INTELLIGENCE is the only "sourced from
  // intelligence" value this enum has -- there's no separate
  // MARKET_INTELLIGENCE value to switch to, so this keeps the enum and only
  // renames its label, which read oddly ("Candidate intelligence") on an
  // opportunity converted from a signal about a client's leadership change,
  // not a candidate.
  CANDIDATE_INTELLIGENCE: "Intelligence",
  FUND_INTRODUCTION: "Fund introduction",
  CLIENT_INBOUND: "Client inbound",
  EXISTING_RELATIONSHIP: "Existing relationship",
  WEBSITE_INBOUND: "Website inbound",

  // Fee / engagement
  PERCENTAGE_OF_BASE: "% of base salary",
  PERCENTAGE_OF_TOTAL_CASH: "% of total cash",
  DAY_RATE_MARGIN: "Day rate margin",
  RETAINED_SEARCH: "Retained search",
  EXCLUSIVE_CONTINGENT: "Exclusive contingent",
  INTERIM_ASSIGNMENT: "Interim assignment",
  TALENT_MAPPING: "Talent mapping",
  ON_HOLD: "On hold",
  FIXED_TERM: "Fixed term",
  ON_SITE: "On site",
  DIRECT_CLIENT: "Direct client",
  REPEAT_BUSINESS: "Repeat business",
  HIGHLY_CONFIDENTIAL: "Highly confidential",

  // Placement status
  PLANNED_START: "Planned Start",
  GUARANTEE_COMPLETE: "Guarantee Complete",
  LEFT_IN_GUARANTEE: "Left During Guarantee",
  FELL_THROUGH: "Fell Through",

  // Investment stage
  NEWLY_ACQUIRED: "Newly Acquired (< 12 months)",
  EARLY_HOLD: "Early Hold (12 to 24 months)",
  MID_HOLD: "Mid Hold (25 to 48 months)",
  LATE_HOLD: "Late Hold (> 48 months)",
  EXIT_ANNOUNCED: "Exit Announced",

  // Off-limits (ACTIVE_CLIENT and DO_NOT_CONTACT for this reason enum share
  // their raw values with OrganizationStatus/PersonRelationshipStatus/etc, so
  // they use the single sentence-case entries above, not a separate one here)
  PLACEMENT_GUARANTEE: "Placement Guarantee",
  MANDATE_SPECIFIC: "Mandate-Specific",
  INTERNAL_DECISION: "Internal Decision",

  CV: "CV",
  JOB_DESCRIPTION: "Job Description",
  // DocumentCategory (Round 8 Part E)
  CALL_TRANSCRIPT: "Call transcript",

  // IntelligenceDismissReason (screen 23, DlgR4Dismiss)
  NOT_RELEVANT: "Not relevant to our work",
  WRONG_COMPANY: "Wrong company",
  ALREADY_KNEW: "We already knew",

  // IntelligenceType (Round 6 Part H, I2/I4: "Leadership Change" etc. were
  // Title Case via humanizeEnum; sentence case throughout, matching every
  // other multi-word enum fixed on this branch).
  LEADERSHIP_CHANGE: "Leadership change",
  POTENTIAL_VACANCY: "Potential vacancy",
  ACTIVE_VACANCY: "Active vacancy",
  INTERNATIONAL_EXPANSION: "International expansion",
  EXIT_PREPARATION: "Exit preparation",
  FINANCE_TEAM_WEAKNESS: "Finance team weakness",
  FAILED_SEARCH: "Failed search",
  AGENCY_DISSATISFACTION: "Agency dissatisfaction",
  CANDIDATE_MOVEMENT: "Candidate movement",

  // IntelligenceReviewState (Round 6 Part H, I4 Signal facts "Status" --
  // matches the review queue's own tab names, not a raw "Pending Review").
  PENDING_REVIEW: "To review",

  // InterviewOutcome
  COMPLETED_PROGRESS: "Positive, moved forward",
  COMPLETED_HOLD: "On hold",
  COMPLETED_REJECT: "Not progressing",
  CANDIDATE_WITHDREW: "Candidate withdrew",
  AWAITING_FEEDBACK: "Awaiting feedback",
  RESCHEDULED: "Rescheduled",

  // RoleAtFirm (Round 8 Part C: found via the import template's Allowed
  // values sheet, but this was already Title Case on the person form's own
  // "Role at the firm" select too, which also calls label() for this enum)
  MANAGING_PARTNER: "Managing partner",
  OPERATING_PARTNER: "Operating partner",
  INVESTMENT_DIRECTOR: "Investment director",
  HEAD_OF_TALENT: "Head of talent",
  HEAD_OF_PORTFOLIO: "Head of portfolio",
  PORTFOLIO_CEO: "Portfolio CEO",
  PORTFOLIO_CFO: "Portfolio CFO",

  // PersonCategory (Round 8 Part C import "Type" field -- matches the person
  // form's own WHO_ARE_THEY wording, which hardcodes this rather than calling
  // label())
  CLIENT_CONTACT: "Client contact",
};

export function label(value: string | null | undefined): string {
  if (!value) return "";
  return OVERRIDES[value] ?? humanizeEnum(value);
}

/**
 * Round 6 Part H (I2, I4): the Log signal dialog's "How sure are we?" toggle
 * and the signal detail page's "How sure" fact both need the same three
 * friendly words for IntelligenceConfidence, not label()'s raw enum
 * humanisation ("Unverified", "Partially Verified", "Verified") -- kept here,
 * shared, rather than each screen inventing its own wording.
 */
export const INTELLIGENCE_CONFIDENCE_LABEL: Record<"UNVERIFIED" | "PARTIALLY_VERIFIED" | "VERIFIED", string> = {
  UNVERIFIED: "Rumour",
  PARTIALLY_VERIFIED: "Likely",
  VERIFIED: "Verified",
};

/** Short role label for the Users table and invite dialog (screen 12/d13) — label() above is used elsewhere (sidebar, etc). */
export const ROLE_SHORT_LABEL: Record<string, string> = {
  ADMIN: "Admin",
  STANDARD: "Consultant",
  READ_ONLY: "Read only",
};

/** Admin-configurable in Settings > Opportunities; this is the seeded/fallback default. */
export const OPPORTUNITY_STAGE_PROBABILITY: Record<string, number> = {
  SIGNAL_IDENTIFIED: 5,
  CONTACT_IDENTIFIED: 10,
  CONTACTED: 15,
  DISCOVERY_ARRANGED: 25,
  QUALIFIED: 40,
  PROPOSAL_OR_TERMS: 65,
  WON: 100,
  LOST: 0,
  ON_HOLD: 0,
};

export const STATUS_TONE: Record<string, "success" | "warning" | "danger" | "info" | "neutral"> = {
  ACTIVE_CLIENT: "success",
  ACTIVE_RELATIONSHIP: "success",
  WON: "success",
  FILLED: "success",
  PLACED: "success",
  QUALIFIED: "success",
  DO_NOT_CONTACT: "danger",
  ARCHIVED: "neutral",
  LOST: "danger",
  CANCELLED: "danger",
  REJECTED: "danger",
  WITHDRAWN: "danger",
  DORMANT: "neutral",
  ON_HOLD: "warning",
  PROSPECT: "info",
  TARGET: "info",
  RESEARCH: "neutral",
  RESEARCH_ONLY: "neutral",
};

export function statusTone(value: string | null | undefined) {
  if (!value) return "neutral" as const;
  return STATUS_TONE[value] ?? ("neutral" as const);
}
