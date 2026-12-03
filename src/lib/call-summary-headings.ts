/**
 * Round 8 fixes (R8CallReviewLong): the fixed set of short headings "Their
 * situation"/"Their brief" is broken into, one per kind of call -- never a
 * freeform heading the model invents. Shared between the server-only AI
 * helper (call-transcript-ai.ts, which asks the model for bullets per key)
 * and the client-side review/timeline UI (which needs the same headings,
 * in the same order, to edit and display them) -- this file has no
 * "server-only" import so both sides can use it.
 */
export const CANDIDATE_SITUATION_HEADINGS = [
  { key: "package", heading: "Package" },
  { key: "noticeAndAvailability", heading: "Notice and availability" },
  { key: "location", heading: "Location" },
  { key: "whatTheyWantNext", heading: "What they want next" },
  { key: "concerns", heading: "Concerns" },
  { key: "otherSearches", heading: "Other searches" },
] as const;

export const CLIENT_SITUATION_HEADINGS = [
  { key: "role", heading: "Role" },
  { key: "package", heading: "Package" },
  { key: "location", heading: "Location" },
  { key: "mustHaves", heading: "Must haves" },
  { key: "timing", heading: "Timing" },
  { key: "process", heading: "Process" },
] as const;

export type SituationHeading = { key: string; heading: string };
