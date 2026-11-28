import { INTELLIGENCE_CONFIDENCE_LABEL } from "@/lib/labels";

/** Shared between the Log signal dialog and the signal detail page's Edit dialog, so they never drift apart. */
export const INTELLIGENCE_TYPES = [
  "LEADERSHIP_CHANGE",
  "POTENTIAL_VACANCY",
  "ACTIVE_VACANCY",
  "ACQUISITION",
  "INTEGRATION",
  "CARVE_OUT",
  "TRANSFORMATION",
  "INTERNATIONAL_EXPANSION",
  "EXIT_PREPARATION",
  "REFINANCING",
  "FINANCE_TEAM_WEAKNESS",
  "FAILED_SEARCH",
  "AGENCY_DISSATISFACTION",
  "CANDIDATE_MOVEMENT",
  "OTHER",
];

export const INTELLIGENCE_CONFIDENCE_OPTIONS = [
  { value: "UNVERIFIED", label: INTELLIGENCE_CONFIDENCE_LABEL.UNVERIFIED },
  { value: "PARTIALLY_VERIFIED", label: INTELLIGENCE_CONFIDENCE_LABEL.PARTIALLY_VERIFIED },
  { value: "VERIFIED", label: INTELLIGENCE_CONFIDENCE_LABEL.VERIFIED },
] as const;

export const INTELLIGENCE_RELEVANCE_OPTIONS = [
  { value: "LOW", label: "Low" },
  { value: "MEDIUM", label: "Medium" },
  { value: "HIGH", label: "High" },
] as const;
