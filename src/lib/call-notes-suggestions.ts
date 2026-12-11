import "server-only";
import { prisma } from "@/lib/prisma";
import { label } from "@/lib/labels";
import { formatMoney } from "@/lib/utils";
import { COUNTRIES } from "@/lib/iso";
import { noticePeriodDisplayLabel } from "@/lib/notice-period";
import { formatShortWeekdayDate } from "@/lib/datetime";
import { candidateBoardColumn, CANDIDATE_BOARD_COLUMNS, type CandidateBoardColumn } from "@/lib/rules";
import type { CandidateProcessStage, OpportunityStage, MandateStatus, CriterionPriority } from "@prisma/client";
import type { MandateBriefJson } from "@/lib/mandate-brief";

/**
 * Round 8 Part E review page (R8CallReview/R8CallClient): one flat, uniform
 * row shape for every suggestion group ("Update [record]", "Brief", "Tasks",
 * "Stage") -- old value struck through, new value in bold, its own
 * checkbox, every row independently editable. A flat list keeps the Review
 * page, the batch page and the apply-on-save code all working off the same
 * shape instead of four bespoke ones.
 */
export type SuggestionGroup = "update" | "brief" | "criterion" | "task" | "stage";

export type SuggestionRow = {
  /** Stable within one draft, e.g. "update:base", "task:0", "stage:move". */
  id: string;
  group: SuggestionGroup;
  label: string;
  /** Struck-through text; null when there's nothing to strike (e.g. a brand new task). */
  oldValue: string | null;
  /** Bold text; what gets applied if ticked. Editable before Save. */
  newValue: string;
  checkedByDefault: boolean;
  /** Opaque to the UI; read back by the apply step (see applySuggestions below). */
  meta?: Record<string, unknown>;
};

// ---------------------------------------------------------------------------
// Candidate (person) fields -- Round 8 Part D's CandidateProfile is the
// source of truth for what's editable on a candidate; this is deliberately
// a subset (the fields R8CallReview actually pictures: notice, base, bonus,
// equity, preferred countries), not the whole person-form -- "limited to
// fields that actually exist on that record type" is about never inventing
// a field, not about enumerating every editable field on the form.
// ---------------------------------------------------------------------------

export const CANDIDATE_FIELD_KEYS = ["notice", "base", "bonus", "equity", "preferredCountries"] as const;
export type CandidateFieldKey = (typeof CANDIDATE_FIELD_KEYS)[number];

export const CANDIDATE_FIELD_LABELS: Record<CandidateFieldKey, string> = {
  notice: "Notice",
  base: "Base",
  bonus: "Bonus",
  equity: "Equity",
  preferredCountries: "Will work in",
};

function countryCodeFromName(name: string): string | null {
  const needle = name.trim().toLowerCase();
  return COUNTRIES.find((c) => c.name.toLowerCase() === needle || c.code.toLowerCase() === needle)?.code ?? null;
}

type CandidateProfileNow = {
  noticePeriodValue: number | null;
  noticePeriodUnit: string | null;
  currentBaseAmount: unknown;
  currentBaseCurrency: string | null;
  currentBonusPercentage: unknown;
  equityType: string | null;
  preferredCountries: string[];
};

/** What the AI extraction step returns for a candidate call -- plain text as said on the call, not yet diffed against "now". */
export type CandidateExtractedFields = Partial<Record<CandidateFieldKey, string>>;

/**
 * Builds the "Update [name]" rows by diffing the AI's extraction against the
 * candidate's current CandidateProfile -- same shape of diff as Part D's
 * "Details from CV" (now vs. from-CV), just a different source field.
 */
/** Round 8 fixes #1/#2: "keep the currency already on that field" -- a figure is formatted in whatever currency the record already has, old and new alike, falling back to the workspace's own currency only when the field was empty. */
export function buildCandidateUpdateSuggestions(now: CandidateProfileNow, extracted: CandidateExtractedFields, workspaceCurrency: string): SuggestionRow[] {
  const rows: SuggestionRow[] = [];

  if (extracted.notice) {
    const nowText = noticePeriodDisplayLabel(now.noticePeriodValue, now.noticePeriodUnit) || null;
    if (!nowText || nowText.toLowerCase() !== extracted.notice.trim().toLowerCase()) {
      rows.push({ id: "update:notice", group: "update", label: CANDIDATE_FIELD_LABELS.notice, oldValue: nowText, newValue: extracted.notice.trim(), checkedByDefault: true });
    }
  }

  if (extracted.base) {
    const nowAmount = now.currentBaseAmount != null ? Number(now.currentBaseAmount) : null;
    const baseCurrency = now.currentBaseCurrency || workspaceCurrency;
    const nowText = nowAmount != null ? formatMoney(nowAmount, baseCurrency) : null;
    const newDigits = extracted.base.replace(/[^\d.]/g, "");
    const newAmount = newDigits ? Number(newDigits) : null;
    if (newAmount != null && newAmount !== nowAmount) {
      rows.push({
        id: "update:base",
        group: "update",
        label: CANDIDATE_FIELD_LABELS.base,
        oldValue: nowText,
        newValue: formatMoney(newAmount, baseCurrency),
        checkedByDefault: true,
        meta: { amount: newAmount },
      });
    }
  }

  if (extracted.bonus) {
    const nowPct = now.currentBonusPercentage != null ? Number(now.currentBonusPercentage) : null;
    const newDigits = extracted.bonus.replace(/[^\d.]/g, "");
    const newPct = newDigits ? Number(newDigits) : null;
    if (newPct != null && newPct !== nowPct) {
      rows.push({
        id: "update:bonus",
        group: "update",
        label: CANDIDATE_FIELD_LABELS.bonus,
        oldValue: nowPct != null ? `Up to ${nowPct}%` : null,
        newValue: `Up to ${newPct}%`,
        checkedByDefault: true,
        meta: { percentage: newPct },
      });
    }
  }

  if (extracted.equity) {
    const equityKey = equityKeyFromText(extracted.equity);
    if (equityKey && equityKey !== now.equityType) {
      rows.push({
        id: "update:equity",
        group: "update",
        label: CANDIDATE_FIELD_LABELS.equity,
        oldValue: now.equityType ? label(now.equityType) : null,
        newValue: label(equityKey),
        checkedByDefault: true,
        meta: { equityType: equityKey },
      });
    }
  }

  if (extracted.preferredCountries) {
    const names = extracted.preferredCountries.split(",").map((s) => s.trim()).filter(Boolean);
    const codes = [...new Set(names.map(countryCodeFromName).filter((c): c is string => Boolean(c)))];
    const nowCodes = [...new Set(now.preferredCountries)];
    const same = nowCodes.length > 0 && nowCodes.length === codes.length && nowCodes.every((c) => codes.includes(c));
    if (codes.length > 0 && !same) {
      const merged = [...new Set([...nowCodes, ...codes])];
      rows.push({
        id: "update:preferredCountries",
        group: "update",
        label: CANDIDATE_FIELD_LABELS.preferredCountries,
        oldValue: nowCodes.length ? nowCodes.map((c) => COUNTRIES.find((x) => x.code === c)?.name ?? c).join(", ") : null,
        newValue: merged.map((c) => COUNTRIES.find((x) => x.code === c)?.name ?? c).join(", "),
        checkedByDefault: true,
        meta: { countryCodes: merged },
      });
    }
  }

  return rows;
}

/**
 * Everything below re-derives the value to write from `row.newValue` first,
 * falling back to the row's `meta` only when the (possibly hand-edited)
 * text can't be parsed. This matters: the Review page lets every suggestion
 * be edited in place before Save (brief, "Every suggestion is directly
 * editable"), and the client only ever sends back the edited `newValue` --
 * trusting stale `meta` from the original AI extraction first would mean an
 * edit silently gets thrown away and the *original* suggested value gets
 * written instead. (Found by testing this end to end against the real
 * database -- see the build report.)
 */
function numberFromText(text: string): number | null {
  const n = Number(text.replace(/[^\d.]/g, ""));
  return Number.isFinite(n) && text.replace(/[^\d.]/g, "").length > 0 ? n : null;
}

function equityKeyFromText(text: string): string | null {
  const t = text.toLowerCase();
  if (t.includes("sweet")) return "SWEET_EQUITY";
  if (t.includes("option")) return "OPTIONS";
  if (t.includes("co") && t.includes("invest")) return "CO_INVEST";
  if (t.includes("none")) return "NONE";
  return null;
}

function countryCodesFromText(text: string): string[] {
  return [...new Set(text.split(",").map((s) => countryCodeFromName(s.trim())).filter((c): c is string => Boolean(c)))];
}

export async function applyCandidateUpdateRows(personId: string, rows: { id: string; newValue: string; meta?: Record<string, unknown> }[]) {
  if (rows.length === 0) return;
  const update: Record<string, unknown> = {};

  for (const row of rows) {
    if (row.id === "update:notice") {
      const monthsMatch = /(\d+)/.exec(row.newValue);
      update.noticePeriodValue = row.newValue.toLowerCase().includes("immediate") ? 0 : monthsMatch ? Number(monthsMatch[1]) : null;
      update.noticePeriodUnit = row.newValue.toLowerCase().includes("immediate") ? "immediate" : "months";
    } else if (row.id === "update:base") {
      const amount = numberFromText(row.newValue) ?? (typeof row.meta?.amount === "number" ? row.meta.amount : null);
      if (amount != null) update.currentBaseAmount = amount;
    } else if (row.id === "update:bonus") {
      const pct = numberFromText(row.newValue) ?? (typeof row.meta?.percentage === "number" ? row.meta.percentage : null);
      if (pct != null) update.currentBonusPercentage = pct;
    } else if (row.id === "update:equity") {
      const equityType = equityKeyFromText(row.newValue) ?? (typeof row.meta?.equityType === "string" ? row.meta.equityType : null);
      if (equityType) update.equityType = equityType;
    } else if (row.id === "update:preferredCountries") {
      const fromText = countryCodesFromText(row.newValue);
      const codes = fromText.length > 0 ? fromText : Array.isArray(row.meta?.countryCodes) ? (row.meta!.countryCodes as string[]) : null;
      if (codes) update.preferredCountries = codes;
    }
  }

  if (Object.keys(update).length === 0) return;
  await prisma.candidateProfile.upsert({ where: { personId }, update, create: { personId, ...update } as never });
}

// ---------------------------------------------------------------------------
// Opportunity / Mandate "Update the [record]" and "Brief" fields.
//
// Opportunity/Mandate have no dedicated structured columns for the
// conversational "brief" items R8CallClient pictures (base range, reports
// to, location, must have) -- same situation Part D hit with CV
// "qualifications" having no column of its own, which it solved by
// appending into the nearest free-text field (careerSummary) rather than
// inventing a column. This follows that precedent: ticked Brief rows are
// appended as labelled lines into Opportunity.notes / Mandate.businessContext.
// ---------------------------------------------------------------------------

export type ClientRecordKind = "opportunity" | "mandate";

export const OPPORTUNITY_UPDATE_KEYS = ["estimatedFee", "chance", "expectedClose"] as const;

/** Round 11 Pack C (C8): one criterion the AI pulled out of a client brief call -- title under 12 words, written as what the candidate has done or is. */
export type ExtractedCriterion = { title: string; description: string; priority: CriterionPriority };

/**
 * Round 11 Pack C (C8): a client call's brief fields, in the exact shape
 * `mandateFieldsFromBriefJson` already maps onto Mandate's own columns (see
 * mandate-brief.ts) -- the AI call, the mandate-dedicated review dialog and
 * an opportunity's briefJson column all share this one shape, so the
 * mapping is only ever written once. Replaces the old, narrower
 * "brief: {base, reportsTo, location, mustHave}" shape from Round 8.
 */
export type ClientExtractedFields = {
  estimatedFee?: string;
  chance?: string;
  expectedClose?: string;
  brief?: MandateBriefJson;
  criteria?: ExtractedCriterion[];
};

function workArrangementLabel(v: string | null | undefined): string | undefined {
  if (!v) return undefined;
  try {
    return label(v);
  } catch {
    return v;
  }
}

function baseSalaryText(brief: MandateBriefJson): string | null {
  if (brief.minBaseAmount == null && brief.maxBaseAmount == null) return null;
  const currency = brief.baseCurrency ?? "GBP";
  if (brief.minBaseAmount != null && brief.maxBaseAmount != null && brief.minBaseAmount !== brief.maxBaseAmount) {
    return `${formatMoney(brief.minBaseAmount, currency)} to ${formatMoney(brief.maxBaseAmount, currency)}`;
  }
  return formatMoney(brief.minBaseAmount ?? brief.maxBaseAmount ?? 0, currency);
}

function bonusEquityText(brief: MandateBriefJson): string | null {
  const parts = [brief.bonusInformation, brief.equityInformation].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : null;
}

function locationText(brief: MandateBriefJson): string | null {
  const parts = [brief.city, countryNameFromCode(brief.countryCode), workArrangementLabel(brief.workArrangement)].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : null;
}

function countryNameFromCode(code: string | undefined): string | undefined {
  if (!code) return undefined;
  return COUNTRIES.find((c) => c.code.toLowerCase() === code.toLowerCase())?.name ?? code;
}

/**
 * Round 11 Pack C (C8 item 7): on an opportunity, brief fields and criteria
 * appear as ordinary rows in the existing "Suggested updates" list (the
 * opportunity keeps R11CallReview.png, unlike a mandate's own dedicated
 * brief+criteria review -- see add-call-notes-dialog.tsx's MandateBriefReview).
 * Each row's `meta` carries the untouched structured value so applying never
 * has to re-parse a possibly-edited display string for a number or enum.
 */
export function buildBriefSuggestions(extracted: ClientExtractedFields): SuggestionRow[] {
  const brief = extracted.brief;
  const rows: SuggestionRow[] = [];
  if (brief) {
    if (brief.roleSummary) rows.push({ id: "brief:roleSummary", group: "brief", label: "Role summary", oldValue: null, newValue: brief.roleSummary, checkedByDefault: true, meta: { field: "roleSummary" } });
    if (brief.businessContext)
      rows.push({ id: "brief:businessContext", group: "brief", label: "Business context", oldValue: null, newValue: brief.businessContext, checkedByDefault: true, meta: { field: "businessContext" } });
    if (brief.requiredExperience)
      rows.push({ id: "brief:requiredExperience", group: "brief", label: "Must haves", oldValue: null, newValue: brief.requiredExperience, checkedByDefault: true, meta: { field: "requiredExperience" } });
    if (brief.preferredExperience)
      rows.push({ id: "brief:preferredExperience", group: "brief", label: "Nice to have", oldValue: null, newValue: brief.preferredExperience, checkedByDefault: true, meta: { field: "preferredExperience" } });
    const baseSalary = baseSalaryText(brief);
    if (baseSalary)
      rows.push({
        id: "brief:baseSalary",
        group: "brief",
        label: "Base salary",
        oldValue: null,
        newValue: baseSalary,
        checkedByDefault: true,
        meta: { field: "baseSalary", minBaseAmount: brief.minBaseAmount, maxBaseAmount: brief.maxBaseAmount, baseCurrency: brief.baseCurrency },
      });
    const bonusEquity = bonusEquityText(brief);
    if (bonusEquity)
      rows.push({
        id: "brief:bonusEquity",
        group: "brief",
        label: "Bonus and equity",
        oldValue: null,
        newValue: bonusEquity,
        checkedByDefault: true,
        meta: { field: "bonusEquity", bonusInformation: brief.bonusInformation, equityInformation: brief.equityInformation },
      });
    if (brief.reportsTo) rows.push({ id: "brief:reportsTo", group: "brief", label: "Reports to", oldValue: null, newValue: brief.reportsTo, checkedByDefault: true, meta: { field: "reportsTo" } });
    const location = locationText(brief);
    if (location)
      rows.push({
        id: "brief:location",
        group: "brief",
        label: "Location",
        oldValue: null,
        newValue: location,
        checkedByDefault: true,
        meta: { field: "location", city: brief.city, countryCode: brief.countryCode, workArrangement: brief.workArrangement },
      });
  }
  (extracted.criteria ?? []).forEach((c, i) => {
    rows.push({
      id: `criterion:${i}`,
      group: "criterion",
      label: label(c.priority),
      oldValue: null,
      newValue: c.title,
      checkedByDefault: true,
      meta: { title: c.title, description: c.description, priority: c.priority },
    });
  });
  return rows;
}

export function buildOpportunityUpdateSuggestions(
  now: { estimatedFeeAmount: unknown; estimatedFeeCurrency: string | null; probabilityOverride: number | null; stageProbabilityDefault: number; expectedDecisionDate: Date | null },
  extracted: ClientExtractedFields,
  workspaceCurrency: string,
): SuggestionRow[] {
  const rows: SuggestionRow[] = [];

  if (extracted.estimatedFee) {
    const nowAmount = now.estimatedFeeAmount != null ? Number(now.estimatedFeeAmount) : null;
    const feeCurrency = now.estimatedFeeCurrency || workspaceCurrency;
    const newAmount = Number(extracted.estimatedFee.replace(/[^\d.]/g, ""));
    if (Number.isFinite(newAmount) && newAmount !== nowAmount) {
      rows.push({
        id: "update:estimatedFee",
        group: "update",
        label: "Estimated fee",
        oldValue: nowAmount != null ? formatMoney(nowAmount, feeCurrency) : null,
        newValue: formatMoney(newAmount, feeCurrency),
        checkedByDefault: true,
        meta: { amount: newAmount },
      });
    }
  }

  if (extracted.chance) {
    const nowPct = now.probabilityOverride ?? now.stageProbabilityDefault;
    const newPct = Number(extracted.chance.replace(/[^\d.]/g, ""));
    if (Number.isFinite(newPct) && newPct !== nowPct) {
      rows.push({ id: "update:chance", group: "update", label: "Chance", oldValue: `${nowPct}%`, newValue: `${newPct}%`, checkedByDefault: true, meta: { percentage: newPct } });
    }
  }

  if (extracted.expectedClose) {
    const parsed = new Date(extracted.expectedClose);
    if (!Number.isNaN(parsed.getTime())) {
      const nowText = now.expectedDecisionDate ? now.expectedDecisionDate.toLocaleDateString("en-GB", { month: "long", year: "numeric" }) : null;
      const newText = parsed.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
      if (nowText !== newText) {
        rows.push({ id: "update:expectedClose", group: "update", label: "Expected close", oldValue: nowText, newValue: newText, checkedByDefault: true, meta: { date: parsed.toISOString() } });
      }
    }
  }

  return rows;
}

export async function applyOpportunityUpdateRows(opportunityId: string, rows: { id: string; newValue: string; meta?: Record<string, unknown> }[]) {
  const update: Record<string, unknown> = {};
  for (const row of rows) {
    if (row.id === "update:estimatedFee") {
      const amount = numberFromText(row.newValue) ?? (typeof row.meta?.amount === "number" ? row.meta.amount : null);
      if (amount != null) update.estimatedFeeAmount = amount;
    } else if (row.id === "update:chance") {
      const pct = numberFromText(row.newValue) ?? (typeof row.meta?.percentage === "number" ? row.meta.percentage : null);
      if (pct != null) {
        update.probabilityOverride = pct;
        update.isProbabilityOverridden = true;
      }
    } else if (row.id === "update:expectedClose") {
      // Prefer re-parsing the (possibly edited) displayed text; only fall
      // back to the original meta.date when that text isn't a valid date
      // (e.g. still showing the "December 2026" display format, which
      // Date() can parse fine, so this only really kicks in if someone
      // clears the field).
      const fromText = new Date(row.newValue);
      const date = !Number.isNaN(fromText.getTime()) ? fromText : typeof row.meta?.date === "string" ? new Date(row.meta.date) : null;
      if (date && !Number.isNaN(date.getTime())) update.expectedDecisionDate = date;
    }
  }
  if (Object.keys(update).length > 0) await prisma.opportunity.update({ where: { id: opportunityId }, data: update });
}

function briefJsonPatchFromRows(rows: { newValue: string; meta?: Record<string, unknown> }[]): Partial<MandateBriefJson> {
  const patch: Partial<MandateBriefJson> = {};
  for (const row of rows) {
    const field = row.meta?.field as string | undefined;
    if (!field) continue;
    if (field === "baseSalary") {
      if (typeof row.meta?.minBaseAmount === "number") patch.minBaseAmount = row.meta.minBaseAmount;
      if (typeof row.meta?.maxBaseAmount === "number") patch.maxBaseAmount = row.meta.maxBaseAmount;
      if (typeof row.meta?.baseCurrency === "string") patch.baseCurrency = row.meta.baseCurrency;
    } else if (field === "bonusEquity") {
      if (typeof row.meta?.bonusInformation === "string") patch.bonusInformation = row.meta.bonusInformation;
      if (typeof row.meta?.equityInformation === "string") patch.equityInformation = row.meta.equityInformation;
    } else if (field === "location") {
      if (typeof row.meta?.city === "string") patch.city = row.meta.city;
      if (typeof row.meta?.countryCode === "string") patch.countryCode = row.meta.countryCode;
      if (typeof row.meta?.workArrangement === "string") patch.workArrangement = row.meta.workArrangement as MandateBriefJson["workArrangement"];
    } else {
      // roleSummary/businessContext/requiredExperience/preferredExperience/reportsTo: a single
      // editable string, so the (possibly hand-edited) `newValue` itself is the value to save.
      (patch as Record<string, unknown>)[field] = row.newValue;
    }
  }
  return patch;
}

/**
 * Round 11 Pack C (C8 item 7): ticked "brief"/"criterion" rows from an
 * opportunity's own Suggested updates list, merged into Opportunity.briefJson
 * (a second brief call refines the same JSON blob rather than overwriting
 * fields a first call already found) and new MandateCriterion rows linked to
 * the opportunity. On Convert to mandate, both already get copied onto the
 * new mandate (mandateFieldsFromBriefJson + the existing criteria-reparenting
 * code in opportunities/actions.ts) -- this function only has to get them
 * onto the opportunity in the first place.
 *
 * Simplification: a COMPANY-kind opportunity with more than one still-open
 * role links new criteria to the opportunity itself rather than picking a
 * single role automatically (the brief's "AI assigns each item to the role
 * it belongs to" would need the model to see each role's own title and
 * return a per-role split, which this pass does not attempt) -- a role-kind
 * opportunity, or a company opportunity with exactly one open role, links
 * correctly to that one role.
 */
export async function applyBriefAndCriteriaToOpportunity(opportunityId: string, rows: Pick<SuggestionRow, "group" | "label" | "newValue" | "meta">[]) {
  const briefRows = rows.filter((r) => r.group === "brief");
  const criterionRows = rows.filter((r) => r.group === "criterion");
  if (briefRows.length === 0 && criterionRows.length === 0) return;

  const opportunity = await prisma.opportunity.findUniqueOrThrow({
    where: { id: opportunityId },
    select: { kind: true, briefJson: true, roles: { where: { mandateId: null }, select: { id: true, briefJson: true } } },
  });
  const singleOpenRole = opportunity.kind === "COMPANY" && opportunity.roles.length === 1 ? opportunity.roles[0] : null;
  const targetRoleId = opportunity.kind === "COMPANY" ? (singleOpenRole?.id ?? null) : null;

  if (briefRows.length > 0) {
    const patch = briefJsonPatchFromRows(briefRows);
    if (targetRoleId) {
      const existing = JSON.parse(singleOpenRole?.briefJson || "{}") as Partial<MandateBriefJson>;
      await prisma.opportunityRole.update({ where: { id: targetRoleId }, data: { briefJson: JSON.stringify({ ...existing, ...patch }) } });
    } else {
      const existing = JSON.parse(opportunity.briefJson || "{}") as Partial<MandateBriefJson>;
      await prisma.opportunity.update({ where: { id: opportunityId }, data: { briefJson: JSON.stringify({ ...existing, ...patch }) } });
    }
  }

  if (criterionRows.length > 0) {
    const existingCount = targetRoleId
      ? await prisma.mandateCriterion.count({ where: { opportunityRoleId: targetRoleId } })
      : await prisma.mandateCriterion.count({ where: { opportunityId } });
    await prisma.mandateCriterion.createMany({
      data: criterionRows.map((r, i) => ({
        opportunityId: targetRoleId ? null : opportunityId,
        opportunityRoleId: targetRoleId,
        title: String(r.meta?.title ?? r.newValue),
        description: String(r.meta?.description ?? ""),
        priority: (r.meta?.priority as CriterionPriority) ?? "IMPORTANT",
        position: existingCount + i,
      })),
    });
  }
}

// ---------------------------------------------------------------------------
// Stage moves -- R8CallReview/R8CallClient show exactly one Stage row, so
// this builds at most one.
// ---------------------------------------------------------------------------

const CANDIDATE_COLUMN_TO_STAGE: Record<CandidateBoardColumn, CandidateProcessStage> = {
  Longlist: "LONGLISTED",
  Approached: "CONTACTED",
  Interested: "INTERESTED",
  Shortlist: "CLIENT_REVIEW",
  Interviews: "FIRST_INTERVIEW",
  Offer: "OFFER",
  Placed: "PLACED",
};

export function buildCandidateProcessStageSuggestion(
  process: { id: string; stage: CandidateProcessStage; mandateTitle: string; orgName: string } | null,
  toColumn: string | null,
): SuggestionRow | null {
  if (!process || !toColumn) return null;
  const fromColumn = candidateBoardColumn(process.stage);
  const match = CANDIDATE_BOARD_COLUMNS.find((c) => c.toLowerCase() === toColumn.trim().toLowerCase());
  if (!match || match === fromColumn) return null;
  // Only forward progress -- never suggest moving a candidate backwards.
  if (fromColumn && CANDIDATE_BOARD_COLUMNS.indexOf(match) <= CANDIDATE_BOARD_COLUMNS.indexOf(fromColumn)) return null;
  return {
    id: "stage:move",
    group: "stage",
    label: `${process.orgName} · ${process.mandateTitle}`,
    oldValue: fromColumn,
    newValue: match,
    checkedByDefault: false, // brief: "Everything is ticked by default except stage moves."
    meta: { targetType: "candidateProcess", candidateProcessId: process.id, toStage: CANDIDATE_COLUMN_TO_STAGE[match] },
  };
}

export function buildOpportunityStageSuggestion(current: OpportunityStage, toStageRaw: string | null): SuggestionRow | null {
  if (!toStageRaw) return null;
  const toStage = toStageRaw.trim().toUpperCase().replace(/\s+/g, "_") as OpportunityStage;
  if (toStage === current) return null;
  // WON/LOST/ON_HOLD each need extra fields (loss reason, hold review date, …)
  // a call-note suggestion can't safely fill in, so a call can only ever
  // suggest moving between the plain forward-progress stages.
  const valid = ["SIGNAL_IDENTIFIED", "CONTACT_IDENTIFIED", "CONTACTED", "DISCOVERY_ARRANGED", "QUALIFIED", "PROPOSAL_OR_TERMS"];
  if (!valid.includes(toStage)) return null;
  return {
    id: "stage:move",
    group: "stage",
    label: "",
    oldValue: label(current),
    newValue: label(toStage),
    checkedByDefault: false,
    meta: { targetType: "opportunity", toStage },
  };
}

export function buildMandateStageSuggestion(current: MandateStatus, toStatusRaw: string | null): SuggestionRow | null {
  if (!toStatusRaw) return null;
  const toStatus = toStatusRaw.trim().toUpperCase().replace(/\s+/g, "_") as MandateStatus;
  if (toStatus === current) return null;
  // Same reasoning as the opportunity version above -- FILLED/CANCELLED/ON_HOLD need extra fields.
  const valid = ["BRIEF_RECEIVED", "SEARCH_ACTIVE", "LONGLISTING", "SHORTLISTING", "INTERVIEWING", "OFFER"];
  if (!valid.includes(toStatus)) return null;
  return {
    id: "stage:move",
    group: "stage",
    label: "",
    oldValue: label(current),
    newValue: label(toStatus),
    checkedByDefault: false,
    meta: { targetType: "mandate", toStatus },
  };
}

export async function applyStageRow(row: { meta?: Record<string, unknown> }) {
  const meta = row.meta ?? {};
  if (meta.targetType === "candidateProcess" && typeof meta.candidateProcessId === "string" && typeof meta.toStage === "string") {
    await prisma.candidateProcess.update({ where: { id: meta.candidateProcessId }, data: { stage: meta.toStage as CandidateProcessStage, stageEnteredAt: new Date() } });
  } else if (meta.targetType === "opportunity" && typeof meta.toStage === "string") {
    // id is applied by the caller, which knows the opportunityId already.
    return meta.toStage;
  } else if (meta.targetType === "mandate" && typeof meta.toStatus === "string") {
    return meta.toStatus;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Tasks
// ---------------------------------------------------------------------------

export type ExtractedTask = { title: string; ownerName?: string; dueDate?: string };

export function buildTaskSuggestions(tasks: ExtractedTask[]): SuggestionRow[] {
  return tasks.slice(0, 10).map((t, i) => ({
    id: `task:${i}`,
    group: "task" as const,
    label: t.title,
    oldValue: null,
    newValue: [t.ownerName, t.dueDate ? formatDueDateShort(t.dueDate) : null].filter(Boolean).join(" · "),
    checkedByDefault: true,
    meta: { title: t.title, ownerName: t.ownerName ?? null, dueDate: t.dueDate ?? null },
  }));
}

function formatDueDateShort(iso: string): string | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return formatShortWeekdayDate(d);
}

/** Matches a plain spoken name ("Adam Scott") to a workspace user -- same spirit as Part C import's "Match owners to users by name". */
export function matchUserByName(users: { id: string; firstName: string; lastName: string }[], name: string | null | undefined): string | null {
  if (!name) return null;
  const needle = name.trim().toLowerCase();
  const exact = users.find((u) => `${u.firstName} ${u.lastName}`.toLowerCase() === needle);
  if (exact) return exact.id;
  const byFirst = users.find((u) => u.firstName.toLowerCase() === needle);
  return byFirst?.id ?? null;
}
