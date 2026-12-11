/**
 * Shared business rules (SPEC.md section 5). The board, lists, overview and
 * reports all read from here so they agree on wording and numbers.
 */
import type { CandidateProcessStage, CandidateRating, IntelligenceType, MandateStatus, OpportunityStage } from "@prisma/client";
import { label, OPPORTUNITY_STAGE_PROBABILITY } from "@/lib/labels";

export const STALE_THRESHOLDS = {
  opportunityDays: 30,
  organizationVerificationDays: 60,
};

// ---------------------------------------------------------------------------
// Candidate stages → 6 steps shown to users (the 16 stored stages stay as-is)
// ---------------------------------------------------------------------------

export const CANDIDATE_STEP_COUNT = 6;

const CANDIDATE_STEP: Record<CandidateProcessStage, { step: number; label: string } | null> = {
  SOURCED: { step: 1, label: "Longlist" },
  LONGLISTED: { step: 1, label: "Longlist" },
  CONTACT_REQUIRED: { step: 2, label: "Approached" },
  CONTACTED: { step: 2, label: "Approached" },
  INTERESTED: { step: 2, label: "Approached" },
  QUALIFIED: { step: 3, label: "Qualified" },
  SUBMITTED: { step: 4, label: "With client" },
  CLIENT_REVIEW: { step: 4, label: "With client" },
  FIRST_INTERVIEW: { step: 5, label: "Interviewing" },
  FURTHER_INTERVIEW: { step: 5, label: "Interviewing" },
  FINAL_INTERVIEW: { step: 5, label: "Interviewing" },
  OFFER: { step: 6, label: "Offer / placed" },
  PLACED: { step: 6, label: "Offer / placed" },
  // Hidden by default — no longer in the active process
  ON_HOLD: null,
  REJECTED: null,
  WITHDRAWN: null,
};

/** Returns null for stages hidden by default (on hold, rejected, withdrawn). */
export function candidateStep(stage: CandidateProcessStage): { step: number; label: string } | null {
  return CANDIDATE_STEP[stage];
}

export function isCandidateHidden(stage: CandidateProcessStage): boolean {
  return CANDIDATE_STEP[stage] === null;
}

/** "In play" = still an active candidate on the search (not placed, not hidden). */
export function isCandidateInPlay(stage: CandidateProcessStage): boolean {
  return !isCandidateHidden(stage) && stage !== "PLACED";
}

/** Plain-English "Where they are" status shown on the Candidates tab. */
export function candidatePlainStatus(stage: CandidateProcessStage): { label: string } {
  switch (stage) {
    case "CONTACT_REQUIRED":
      return { label: "Not contacted yet" };
    case "CONTACTED":
      return { label: "Awaiting reply" };
    case "INTERESTED":
      return { label: "Interested" };
    case "FIRST_INTERVIEW":
      return { label: "First interview" };
    case "FURTHER_INTERVIEW":
      return { label: "Second interview" };
    case "FINAL_INTERVIEW":
      return { label: "Final interview" };
    case "PLACED":
      return { label: "Placed" };
    case "SOURCED":
    case "LONGLISTED":
      return { label: "Longlist" };
    case "QUALIFIED":
      return { label: "Qualified" };
    case "SUBMITTED":
      return { label: "Submitted" };
    case "CLIENT_REVIEW":
      return { label: "Awaiting client feedback" };
    case "OFFER":
      return { label: "Offer out" };
    case "ON_HOLD":
      return { label: "On hold" };
    case "REJECTED":
      return { label: "Rejected" };
    case "WITHDRAWN":
      return { label: "Withdrawn" };
  }
}

// ---------------------------------------------------------------------------
// Round 5 screen 09/13 — candidate board columns, and the mandate's own
// board column worked out from its furthest candidate (Brief is the only
// manual stage, used only while there are no candidates yet).
// ---------------------------------------------------------------------------

// Round 11 Pack C (C10): "Client interviews" renamed to "Interviews" everywhere it appears.
export const CANDIDATE_BOARD_COLUMNS = ["Longlist", "Approached", "Interested", "Shortlist", "Interviews", "Offer", "Placed"] as const;
export type CandidateBoardColumn = (typeof CANDIDATE_BOARD_COLUMNS)[number];

/** Null for a stage shown in the collapsed "Not progressed"/"Withdrawn" list under the board instead of a column. */
export function candidateBoardColumn(stage: CandidateProcessStage): CandidateBoardColumn | null {
  switch (stage) {
    case "SOURCED":
    case "LONGLISTED":
      return "Longlist";
    case "CONTACT_REQUIRED":
    case "CONTACTED":
      return "Approached";
    case "INTERESTED":
      return "Interested";
    case "QUALIFIED":
    case "SUBMITTED":
    case "CLIENT_REVIEW":
      return "Shortlist";
    case "FIRST_INTERVIEW":
    case "FURTHER_INTERVIEW":
    case "FINAL_INTERVIEW":
      return "Interviews";
    case "OFFER":
      return "Offer";
    case "PLACED":
      return "Placed";
    case "ON_HOLD":
    case "REJECTED":
    case "WITHDRAWN":
      return null;
  }
}

/** Not progressed group label, for a candidate whose stage has no board column (on hold, rejected, withdrawn). */
export const CANDIDATE_NOT_PROGRESSED = "Not progressed";

/**
 * Round 9 section 1: the one name for a candidate's current stage used
 * everywhere outside the board itself (Ask AI, Audit, notifications) --
 * the board column it sits in, or "Not progressed". Never label()/
 * humanizeEnum, which doesn't know the board's grouping and drifts from it.
 */
export function candidateStageLabel(stage: CandidateProcessStage): string {
  return candidateBoardColumn(stage) ?? CANDIDATE_NOT_PROGRESSED;
}

const CANDIDATE_STAGES_BY_BOARD_COLUMN: Record<CandidateBoardColumn, CandidateProcessStage[]> = (() => {
  const result = Object.fromEntries(CANDIDATE_BOARD_COLUMNS.map((c) => [c, [] as CandidateProcessStage[]])) as Record<CandidateBoardColumn, CandidateProcessStage[]>;
  for (const stage of Object.keys(CANDIDATE_STEP) as CandidateProcessStage[]) {
    const column = candidateBoardColumn(stage);
    if (column) result[column].push(stage);
  }
  return result;
})();

const CANDIDATE_NOT_PROGRESSED_STAGES: CandidateProcessStage[] = ["ON_HOLD", "REJECTED", "WITHDRAWN"];

/**
 * Round 9 section 1: given a stage name as a user (or the Ask AI model)
 * would type it -- a board column name or "Not progressed" -- return the
 * underlying stored stages it covers, for filtering. Case-insensitive;
 * null when it matches no known stage name.
 */
export function candidateStagesForName(name: string): CandidateProcessStage[] | null {
  const normalized = name.trim().toLowerCase();
  if (normalized === CANDIDATE_NOT_PROGRESSED.toLowerCase()) return CANDIDATE_NOT_PROGRESSED_STAGES;
  const column = CANDIDATE_BOARD_COLUMNS.find((c) => c.toLowerCase() === normalized);
  return column ? CANDIDATE_STAGES_BY_BOARD_COLUMN[column] : null;
}

export const MANDATE_LIVE_BOARD_COLUMNS = ["Brief", "Searching", "Longlist", "Shortlist", "Interviews", "Offer"] as const;
export type MandateLiveBoardColumn = (typeof MANDATE_LIVE_BOARD_COLUMNS)[number];

const CANDIDATE_TO_MANDATE_BOARD_COLUMN: Record<CandidateBoardColumn, MandateLiveBoardColumn> = {
  Longlist: "Longlist",
  Approached: "Searching",
  Interested: "Searching",
  Shortlist: "Shortlist",
  Interviews: "Interviews",
  Offer: "Offer",
  Placed: "Offer",
};

const MANDATE_BOARD_COLUMN_RANK: Record<MandateLiveBoardColumn, number> = { Brief: 0, Searching: 1, Longlist: 2, Shortlist: 3, Interviews: 4, Offer: 5 };

/** A mandate's board column, worked out from its furthest candidate so it never needs setting by hand, except Brief (no candidates yet). */
export function mandateBoardColumn(candidateStages: CandidateProcessStage[]): MandateLiveBoardColumn {
  if (candidateStages.length === 0) return "Brief";
  let furthest: MandateLiveBoardColumn = "Searching";
  for (const stage of candidateStages) {
    const column = candidateBoardColumn(stage);
    const mapped = column ? CANDIDATE_TO_MANDATE_BOARD_COLUMN[column] : "Searching";
    if (MANDATE_BOARD_COLUMN_RANK[mapped] > MANDATE_BOARD_COLUMN_RANK[furthest]) furthest = mapped;
  }
  return furthest;
}

/**
 * One-line mandate board card summary (R7 02): "No candidates yet" with none
 * visible, "{n} at offer" for the count specifically at the Offer stage when
 * that's the furthest column reached, otherwise the plain total visible
 * candidate count ("14 candidates") — no other per-column wording.
 */
export function mandateBoardCardLine(candidateStages: CandidateProcessStage[]): string {
  const visible = candidateStages.filter((s) => !isCandidateHidden(s));
  if (visible.length === 0) return "No candidates yet";
  const column = mandateBoardColumn(candidateStages);
  if (column === "Offer") {
    const atOffer = visible.filter((s) => {
      const c = candidateBoardColumn(s);
      return c ? CANDIDATE_TO_MANDATE_BOARD_COLUMN[c] === column : false;
    }).length;
    return `${atOffer} at offer`;
  }
  return `${visible.length} candidate${visible.length === 1 ? "" : "s"}`;
}

/**
 * One-line candidate summary for a mandate's list row, e.g.
 * "1 placed, 1 at final interview" — most-advanced groups first, hidden
 * (rejected/withdrawn/on hold) candidates excluded.
 */
export function summariseCandidateProcesses(stages: CandidateProcessStage[]): string {
  const visible = stages.filter((s) => !isCandidateHidden(s));
  if (visible.length === 0) return "No active candidates";
  const counts = new Map<string, { label: string; step: number; count: number }>();
  for (const stage of visible) {
    const step = candidateStep(stage);
    if (!step) continue;
    const key = candidatePlainStatus(stage).label;
    const existing = counts.get(key);
    if (existing) existing.count += 1;
    else counts.set(key, { label: key, step: step.step, count: 1 });
  }
  const groups = [...counts.values()].sort((a, b) => b.step - a.step);
  return groups
    .slice(0, 2)
    .map((g) => `${g.count} ${g.label.toLowerCase()}`)
    .join(", ");
}

/** Fit (section 5): rating A/B/C → Strong/Good/Possible, display only. */
export function fitLabel(rating: CandidateRating): string | null {
  switch (rating) {
    case "A_STRONG":
      return "Strong";
    case "B_RELEVANT":
      return "Good";
    case "C_UNQUALIFIED":
      return "Possible";
    case "D_NOT_RELEVANT":
      return "Not relevant";
    case "NOT_RATED":
      return null;
  }
}

/**
 * Stage-based next-step text used only when no open task is linked to the
 * record. Section 5 spells out Contact required / Contacted / Client review /
 * Offer / Placed; the reference screens (04-mandate-record) show text for
 * every other stage too (Nisha Patel at Identified → "Decide whether to
 * longlist", Michael Tan at Final interview → "Chase client for feedback"),
 * so the remaining stages follow that same pattern — CLAUDE.md has the
 * reference HTML take precedence over the written table where they differ.
 *
 * Round 9 bug 10: SOURCED and LONGLISTED both sit on the board's own
 * Longlist column (candidateBoardColumn above) -- "Decide whether to
 * longlist" on SOURCED read as a bug once a candidate added via "Add to
 * mandate · Start them at Longlist" (stage SOURCED) landed there and the
 * next step still told the user to decide something that had already
 * happened. Both stages now share LONGLISTED's text.
 */
export function candidateNextStepFallback(stage: CandidateProcessStage, candidateFirstName: string): string | null {
  switch (stage) {
    case "SOURCED":
    case "LONGLISTED":
      return "Decide whether to approach";
    case "CONTACT_REQUIRED":
      return `Call ${candidateFirstName} · first contact`;
    case "CONTACTED":
      return "Follow up on interest";
    case "INTERESTED":
      return "Move forward with qualifying";
    case "QUALIFIED":
      return "Submit to client";
    case "SUBMITTED":
      return "Chase client for feedback";
    case "CLIENT_REVIEW":
      return "Chase client for feedback";
    case "FIRST_INTERVIEW":
    case "FURTHER_INTERVIEW":
    case "FINAL_INTERVIEW":
      return "Chase client for feedback";
    case "OFFER":
      return "Chase offer response";
    case "PLACED":
      return "Confirm start date";
    default:
      return null;
  }
}

/** Days at this stage = today minus the date of the latest stage change. */
export function daysAtStage(stageEnteredAt: Date, now: Date = new Date()): number {
  const ms = now.getTime() - stageEnteredAt.getTime();
  return Math.max(0, Math.floor(ms / (24 * 60 * 60 * 1000)));
}

/**
 * Round 2 section 3 — "days spent in each stage" on a record's stage
 * progress bar. Takes an ordered-oldest-first stage history (each entry the
 * stage it moved TO and when) and sums the days spent in each one, so a
 * stage visited more than once (e.g. back out of On hold) still adds up.
 */
export function daysPerStage<T extends string>(history: { stage: T; at: Date }[], now: Date = new Date()): Partial<Record<T, number>> {
  const result: Partial<Record<T, number>> = {};
  for (let i = 0; i < history.length; i++) {
    const entry = history[i];
    if (!entry) continue;
    const start = entry.at;
    const next = history[i + 1];
    const end = next ? next.at : now;
    const days = Math.max(0, Math.floor((end.getTime() - start.getTime()) / (24 * 60 * 60 * 1000)));
    result[entry.stage] = (result[entry.stage] ?? 0) + days;
  }
  return result;
}

// ---------------------------------------------------------------------------
// Opportunities
// ---------------------------------------------------------------------------

/** The six open-pipeline stages, in order; Won/Lost/On hold leave the board. */
export const OPEN_OPPORTUNITY_STAGES: OpportunityStage[] = [
  "SIGNAL_IDENTIFIED",
  "CONTACT_IDENTIFIED",
  "CONTACTED",
  "DISCOVERY_ARRANGED",
  "QUALIFIED",
  "PROPOSAL_OR_TERMS",
];

/** Closed stages leave the board for the Closed tray (section 4.2). */
export const CLOSED_OPPORTUNITY_STAGES: OpportunityStage[] = ["WON", "LOST", "ON_HOLD"];

/**
 * Round 2 section 3 — the record page's stage progress bar: the six open
 * stages only. Round 6 Q5 (R6 screen 04): dropped the extra "Won" step —
 * Convert to mandate (at the end of this same bar) is how an opportunity
 * actually reaches Won, so a won-and-converted opportunity's bar just shows
 * every real stage filled, with the closed date on the last one (see
 * opportunityStageBarStep's history fallback below and finalStepDateLabel
 * on the opportunity record page).
 */
export const OPPORTUNITY_STAGE_BAR_STEPS = [
  "SIGNAL_IDENTIFIED",
  "CONTACT_IDENTIFIED",
  "CONTACTED",
  "DISCOVERY_ARRANGED",
  "QUALIFIED",
  "PROPOSAL_OR_TERMS",
] as const satisfies readonly OpportunityStage[];

export const OPPORTUNITY_STAGE_BAR_LABELS: Record<(typeof OPPORTUNITY_STAGE_BAR_STEPS)[number], string> = {
  SIGNAL_IDENTIFIED: "Signal identified",
  CONTACT_IDENTIFIED: "Contact identified",
  CONTACTED: "Contacted",
  DISCOVERY_ARRANGED: "Discovery arranged",
  QUALIFIED: "Qualified",
  PROPOSAL_OR_TERMS: "Proposal and terms",
};

/** Round 6 Q5 (R6 screen 04): "Medium · 50%" next to Key facts' Chance row — the band name plus the live percentage, which can differ from the three seeded bands when an admin has set a custom probability override. */
export function chanceOfWinningLabel(probability: number): string {
  const band = probability <= 35 ? "Low" : probability >= 65 ? "High" : "Medium";
  return `${band}, ${probability}%`;
}

/** Step number (1–7). Lost/On hold fall back to the last open stage reached, from the history. */
export function opportunityStageBarStep(stage: OpportunityStage, history: { toStage: OpportunityStage }[]): number {
  const steps = OPPORTUNITY_STAGE_BAR_STEPS as readonly string[];
  const idx = steps.indexOf(stage);
  if (idx >= 0) return idx + 1;
  for (let i = history.length - 1; i >= 0; i--) {
    const entry = history[i];
    if (!entry) continue;
    const j = steps.indexOf(entry.toStage);
    if (j >= 0) return j + 1;
  }
  return 1;
}

export function opportunityProbability(opportunity: {
  stage: OpportunityStage;
  probabilityOverride: number | null;
  isProbabilityOverridden: boolean;
}): number {
  return opportunity.isProbabilityOverridden
    ? (opportunity.probabilityOverride ?? 0)
    : (OPPORTUNITY_STAGE_PROBABILITY[opportunity.stage] ?? 0);
}

export function weightedOpportunityValue(opportunity: {
  stage: OpportunityStage;
  probabilityOverride: number | null;
  isProbabilityOverridden: boolean;
  estimatedFeeAmount: number | string | { toString(): string } | null;
}): number {
  const amount = opportunity.estimatedFeeAmount ? Number(opportunity.estimatedFeeAmount.toString()) : 0;
  return (amount * opportunityProbability(opportunity)) / 100;
}

type Moneyish = number | string | { toString(): string } | null | undefined;
function toNumber(v: Moneyish): number | null {
  if (v === null || v === undefined) return null;
  const n = Number(v.toString());
  return Number.isFinite(n) ? n : null;
}

/**
 * Round 9 QA round 2 item 3: a percentage-fee mandate (the default fee
 * type) has no fixedFeeAmount at all -- the header and Fees tab used to show
 * nothing for it beyond the bare percentage. This is the same number both
 * places need: the percentage applied to the midpoint of the salary range
 * (25% of £140,000 midpoint = £35,000), falling back to whichever of
 * min/max is set if only one is.
 */
export function estimatedMandateFeeAmount(mandate: {
  feePercentage: Moneyish;
  minBaseAmount: Moneyish;
  maxBaseAmount: Moneyish;
}): number | null {
  const pct = toNumber(mandate.feePercentage);
  if (!pct) return null;
  const min = toNumber(mandate.minBaseAmount);
  const max = toNumber(mandate.maxBaseAmount);
  const midpoint = min != null && max != null ? (min + max) / 2 : (min ?? max);
  if (midpoint == null) return null;
  return (pct / 100) * midpoint;
}

/** Compact stage names for narrow widgets (overview, board headers); full names elsewhere use label(). */
export const OPPORTUNITY_STAGE_SHORT_LABEL: Partial<Record<OpportunityStage, string>> = {
  SIGNAL_IDENTIFIED: "Signal identified",
  CONTACT_IDENTIFIED: "Contact identified",
  CONTACTED: "Contacted",
  DISCOVERY_ARRANGED: "Discovery",
  QUALIFIED: "Qualified",
  PROPOSAL_OR_TERMS: "Proposal and terms",
};

// ---------------------------------------------------------------------------
// Mandates
// ---------------------------------------------------------------------------

/** The six live-pipeline statuses, in order; Filled/Cancelled/On hold leave the board. */
export const LIVE_MANDATE_STATUSES = [
  "BRIEF_RECEIVED",
  "SEARCH_ACTIVE",
  "LONGLISTING",
  "SHORTLISTING",
  "INTERVIEWING",
  "OFFER",
] as const;

/**
 * Round 6 V1: the Overview "Live mandates" card used to show its own
 * abbreviated labels here (axis row: "Search, Long, Short, Int.") and a
 * slightly-different short form per row (MANDATE_STATUS_SHORT_LABEL) --
 * two more stage-name lists that could drift from the real board and from
 * each other. Both are gone; the card now reads straight from
 * MANDATE_STAGE_BAR_LABELS below, the same single source of truth the real
 * mandate record's stage bar uses (mandates/stage-bar.tsx) and the Pipeline
 * stages settings page now also uses (U5).
 */

/** Closed statuses leave the board for the Closed tray (section 4.3). */
export const CLOSED_MANDATE_STATUSES: MandateStatus[] = ["FILLED", "CANCELLED", "ON_HOLD"];

/**
 * Round 11 A9: Overview and Reports used to disagree on "Offers outstanding"
 * -- Overview counted Offer rows by their own status, Reports counted
 * CandidateProcess rows sitting at the OFFER pipeline stage. The first fix
 * for this (made both read the Offer table) had it backwards: a candidate's
 * stage is kept in step with reality by every stage-change action in this
 * app (changeProcessStageAction, placeCandidateAction) and by
 * syncMandateStatusFromCandidates, which recomputes the mandate's own board
 * column from its candidates' stages on every change -- so the mandate
 * board and this stage are always fresh by construction. The Offer row's
 * own status is not: moving a candidate away from Offer (rejected,
 * withdrawn, or just back to an earlier stage) never touches any Offer row
 * tied to them, so a stale offer can sit at MADE/NEGOTIATING forever after
 * the real outstanding offer has moved on to someone else, on a mandate
 * the board already correctly shows past the Offer column. The candidate's
 * current pipeline stage is the one signal both pages now share: an offer
 * is outstanding exactly when a CandidateProcess is currently at this
 * stage, not whatever an Offer row's own status last said.
 */
export const OUTSTANDING_OFFER_STAGE: CandidateProcessStage = "OFFER";

/** The stage bar on a mandate record: 7 steps, Brief through Filled (section 3 "Stage bar"). */
export const MANDATE_STAGE_BAR_STEPS = [
  "BRIEF_RECEIVED",
  "SEARCH_ACTIVE",
  "LONGLISTING",
  "SHORTLISTING",
  "INTERVIEWING",
  "OFFER",
  "FILLED",
] as const satisfies readonly MandateStatus[];

export const MANDATE_STAGE_BAR_LABELS: Record<(typeof MANDATE_STAGE_BAR_STEPS)[number], string> = {
  BRIEF_RECEIVED: "Brief",
  SEARCH_ACTIVE: "Searching",
  LONGLISTING: "Longlist",
  SHORTLISTING: "Shortlist",
  INTERVIEWING: "Interviews",
  OFFER: "Offer",
  FILLED: "Filled",
};

/**
 * Round 11 Pack C (C4): the stage bar's own 7th circle reads "Placed" (matching the candidate
 * board's last column), distinct from MANDATE_STAGE_BAR_LABELS/mandateStatusLabel above, which
 * stay "Filled" everywhere a mandate's status is named as a word (lists, search, the Mandates
 * list's own Outcome column, which the brief names "Filled or Cancelled" directly).
 */
export const MANDATE_STAGE_BAR_STEP_LABELS: Record<(typeof MANDATE_STAGE_BAR_STEPS)[number], string> = {
  ...MANDATE_STAGE_BAR_LABELS,
  FILLED: "Placed",
};

/** Step number (1–7) for a mandate's status on the record page's stage bar. On hold/Cancelled show at their last active step. */
export function mandateStageBarStep(status: MandateStatus): number {
  const index = (MANDATE_STAGE_BAR_STEPS as readonly MandateStatus[]).indexOf(status);
  return index >= 0 ? index + 1 : 1;
}

/**
 * Round 11 Pack C (C4): the 0-based "current step" index the new shared
 * StageBar component takes -- MANDATE_STAGE_BAR_STEPS.length (every step
 * complete, including Placed) once the mandate is filled, otherwise the
 * stage worked out from the candidates (mandateStageBarStep) minus one.
 */
export function mandateStageBarCurrentIndex(status: MandateStatus): number {
  return status === "FILLED" ? MANDATE_STAGE_BAR_STEPS.length : mandateStageBarStep(status) - 1;
}

/**
 * Round 9 section 1: the one name for a mandate's status used everywhere
 * outside the stage bar itself (lists, search, Ask AI) -- same wording as
 * MANDATE_STAGE_BAR_LABELS, not label()/humanizeEnum's own "Search active"/
 * "Longlisting"/"Shortlisting"/"Interviewing", which disagree with it.
 * Falls back to label() for Cancelled/On hold, outside the 7-step bar.
 */
export function mandateStatusLabel(status: MandateStatus): string {
  return (MANDATE_STAGE_BAR_LABELS as Partial<Record<MandateStatus, string>>)[status] ?? label(status);
}

export type MandateFlowTab = "brief" | "candidates" | "interviews" | "offer";

/** Section 5 "Mandate flow": the record opens on the tab for its current stage. */
export function mandateFlowTab(status: MandateStatus): MandateFlowTab {
  switch (status) {
    case "BRIEF_RECEIVED":
      return "brief";
    case "SEARCH_ACTIVE":
    case "LONGLISTING":
    case "SHORTLISTING":
      return "candidates";
    case "INTERVIEWING":
      return "interviews";
    case "OFFER":
    case "FILLED":
      return "offer";
    default:
      return "candidates";
  }
}

export type MandateBanner = {
  key: "placed_not_filled" | "filled_nobody_placed";
  message: string;
  candidateProcessId?: string;
};

/**
 * Consistency checks (section 5) shown as a banner on the mandate record.
 * Checked in order; the first that applies is shown.
 */
export function mandateConsistencyCheck(
  mandate: { status: MandateStatus },
  candidateProcesses: { id: string; stage: CandidateProcessStage; candidateFirstName: string; candidateLastName: string }[],
): MandateBanner | null {
  const placed = candidateProcesses.find((p) => p.stage === "PLACED");
  if (placed && mandate.status !== "FILLED") {
    return {
      key: "placed_not_filled",
      message: `${placed.candidateFirstName} ${placed.candidateLastName} has been placed, so this search may be finished.`,
      candidateProcessId: placed.id,
    };
  }

  // Round 5 screen 13: a mandate's board column is now derived from its furthest
  // candidate and kept in sync automatically (see candidate-process-actions.ts),
  // so "Offer reached before the mandate's own stage" can no longer happen —
  // this consistency check is retired along with the old manual stage bar.

  if (mandate.status === "FILLED" && !placed) {
    return { key: "filled_nobody_placed", message: "This mandate is marked Filled, but nobody has been recorded as placed." };
  }

  return null;
}

/** Hold stage from acquisition date (organisation record / reports). */
export function holdStageFromAcquisitionDate(
  acquiredAt: Date,
  now: Date = new Date(),
): "NEWLY_ACQUIRED" | "EARLY_HOLD" | "MID_HOLD" | "LATE_HOLD" {
  const months = (now.getTime() - acquiredAt.getTime()) / (30.44 * 24 * 60 * 60 * 1000);
  if (months < 12) return "NEWLY_ACQUIRED";
  if (months < 24) return "EARLY_HOLD";
  if (months < 48) return "MID_HOLD";
  return "LATE_HOLD";
}

// ---------------------------------------------------------------------------
// Misc
// ---------------------------------------------------------------------------

/** A short, display-only form of an organisation's name (e.g. "Vantage Logistics Group" → "Vantage"). */
export function orgShortName(name: string): string {
  return name.split(" ")[0] ?? name;
}

/** True if none of the given activity dates fall within the last `days` days. */
export function hasNoRecentActivity(activityDates: Date[], days: number, now: Date = new Date()): boolean {
  const cutoff = now.getTime() - days * 24 * 60 * 60 * 1000;
  return !activityDates.some((d) => d.getTime() >= cutoff);
}

// ---------------------------------------------------------------------------
// Intelligence
// ---------------------------------------------------------------------------

/** Compact chip label for Market signals (overview) — the full label() wording is too long to fit on one line. */
export const INTELLIGENCE_TYPE_SHORT_LABEL: Record<IntelligenceType, string> = {
  LEADERSHIP_CHANGE: "Leadership",
  POTENTIAL_VACANCY: "Potential role",
  ACTIVE_VACANCY: "Active role",
  ACQUISITION: "Acquisition",
  INTEGRATION: "Integration",
  CARVE_OUT: "Carve-out",
  TRANSFORMATION: "Transformation",
  INTERNATIONAL_EXPANSION: "Expansion",
  EXIT_PREPARATION: "Exit prep",
  REFINANCING: "Refinancing",
  FINANCE_TEAM_WEAKNESS: "Finance team",
  FAILED_SEARCH: "Failed search",
  AGENCY_DISSATISFACTION: "Agency issue",
  CANDIDATE_MOVEMENT: "Candidate move",
  OTHER: "Other",
};

export type IntelligenceSuggestionKind = "create_opportunity" | "update_record" | "add_reminder";

const CREATE_OPPORTUNITY_TYPES: IntelligenceType[] = [
  "POTENTIAL_VACANCY",
  "ACTIVE_VACANCY",
  "ACQUISITION",
  "CARVE_OUT",
  "INTEGRATION",
  "FAILED_SEARCH",
  "AGENCY_DISSATISFACTION",
  "FINANCE_TEAM_WEAKNESS",
];
const UPDATE_RECORD_TYPES: IntelligenceType[] = ["LEADERSHIP_CHANGE", "CANDIDATE_MOVEMENT"];

/**
 * Round 4 screen 30 (R4Intel) -- each signal card's main button does the
 * suggestion itself (create opportunity / update record / add reminder).
 * Derived purely from the signal's type, so no new schema field is needed.
 */
export function suggestedActionFor(item: { type: IntelligenceType; organizationName: string; sourcePersonName?: string | null }): {
  kind: IntelligenceSuggestionKind;
  sentence: string;
  buttonLabel: string;
} {
  if (CREATE_OPPORTUNITY_TYPES.includes(item.type)) {
    return { kind: "create_opportunity", sentence: `Create an opportunity for a search at ${item.organizationName}.`, buttonLabel: "Accept and create opportunity" };
  }
  if (UPDATE_RECORD_TYPES.includes(item.type)) {
    return {
      kind: "update_record",
      sentence: item.sourcePersonName ? `Update ${item.sourcePersonName}'s job and organisation.` : `Update ${item.organizationName}'s record.`,
      buttonLabel: "Accept and update record",
    };
  }
  return { kind: "add_reminder", sentence: `Add ${item.organizationName} to your watch list and set a reminder.`, buttonLabel: "Accept and add reminder" };
}
