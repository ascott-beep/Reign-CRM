import "server-only";
import { prisma } from "@/lib/prisma";
import { label } from "@/lib/labels";
import { formatMoney } from "@/lib/utils";
import { COUNTRIES } from "@/lib/iso";
import { noticePeriodDisplayLabel } from "@/lib/notice-period";
import { candidateBoardColumn, CANDIDATE_BOARD_COLUMNS, type CandidateBoardColumn } from "@/lib/rules";
import type { CandidateProcessStage, OpportunityStage, MandateStatus } from "@prisma/client";

/**
 * Round 8 Part E review page (R8CallReview/R8CallClient): one flat, uniform
 * row shape for every suggestion group ("Update [record]", "Brief", "Tasks",
 * "Stage") -- old value struck through, new value in bold, its own
 * checkbox, every row independently editable. A flat list keeps the Review
 * page, the batch page and the apply-on-save code all working off the same
 * shape instead of four bespoke ones.
 */
export type SuggestionGroup = "update" | "brief" | "task" | "stage";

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
export const BRIEF_FIELD_KEYS = ["base", "reportsTo", "location", "mustHave"] as const;
export type BriefFieldKey = (typeof BRIEF_FIELD_KEYS)[number];
export const BRIEF_FIELD_LABELS: Record<BriefFieldKey, string> = {
  base: "Base",
  reportsTo: "Reports to",
  location: "Location",
  mustHave: "Must have",
};

export type ClientExtractedFields = {
  estimatedFee?: string;
  chance?: string;
  expectedClose?: string;
  brief?: Partial<Record<BriefFieldKey, string>>;
};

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

export function buildBriefSuggestions(extracted: ClientExtractedFields): SuggestionRow[] {
  const brief = extracted.brief;
  if (!brief) return [];
  return BRIEF_FIELD_KEYS.filter((k) => brief[k]).map((k) => ({
    id: `brief:${k}`,
    group: "brief" as const,
    label: BRIEF_FIELD_LABELS[k],
    oldValue: null,
    newValue: brief[k]!.trim(),
    checkedByDefault: true,
  }));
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

export async function applyBriefRowsToOpportunity(opportunityId: string, rows: { label: string; newValue: string }[]) {
  if (rows.length === 0) return;
  const org = await prisma.opportunity.findUnique({ where: { id: opportunityId }, select: { notes: true } });
  const lines = rows.map((r) => `${r.label}: ${r.newValue}`);
  const addition = `Brief (from call):\n${lines.map((l) => `- ${l}`).join("\n")}`;
  const next = org?.notes ? `${org.notes}\n\n${addition}` : addition;
  await prisma.opportunity.update({ where: { id: opportunityId }, data: { notes: next } });
}

export async function applyBriefRowsToMandate(mandateId: string, rows: { label: string; newValue: string }[]) {
  if (rows.length === 0) return;
  const mandate = await prisma.mandate.findUnique({ where: { id: mandateId }, select: { businessContext: true } });
  const lines = rows.map((r) => `${r.label}: ${r.newValue}`);
  const addition = `Brief (from call):\n${lines.map((l) => `- ${l}`).join("\n")}`;
  const next = mandate?.businessContext ? `${mandate.businessContext}\n\n${addition}` : addition;
  await prisma.mandate.update({ where: { id: mandateId }, data: { businessContext: next } });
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
  "Client interviews": "FIRST_INTERVIEW",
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
  return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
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
