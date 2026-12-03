import "server-only";
import { fieldsFor, SPECIAL_FIELDS, type ImportFieldDef } from "@/lib/import/fields";
import { findPersonDuplicates, findOrganizationDuplicates, findOpportunityDuplicates, findMandateDuplicates } from "@/lib/duplicates";
import { findOrganizationMatch } from "@/lib/import/organization-resolve";
import type { CellError, ColumnMapping, DuplicateCandidate, ImportEntityTypeKey, RowPreview } from "@/lib/import/types";

export type MappedRow = {
  /** Atlas field key -> raw text value (last non-empty column wins if more than one column maps to the same field). */
  fields: Record<string, string>;
  /** Raw values of every column mapped to "Add as a tag". */
  tagValues: string[];
  /** Raw values of every column mapped to "Add to notes", with their original column name as a label. */
  noteEntries: { column: string; value: string }[];
};

/** Applies a confirmed Step 2 mapping to one raw row, folding in any Step 3 inline fixes (`overrides`, keyed by Atlas field key). */
export function mapRawRow(mapping: ColumnMapping, raw: Record<string, string>, overrides?: Record<string, string>): MappedRow {
  const fields: Record<string, string> = {};
  const tagValues: string[] = [];
  const noteEntries: { column: string; value: string }[] = [];

  for (const [column, assignment] of Object.entries(mapping)) {
    const value = (raw[column] ?? "").trim();
    if (assignment === SPECIAL_FIELDS.SKIP) continue;
    if (assignment === SPECIAL_FIELDS.TAG) {
      if (value) tagValues.push(value);
      continue;
    }
    if (assignment === SPECIAL_FIELDS.NOTE) {
      if (value) noteEntries.push({ column, value });
      continue;
    }
    if (value || !fields[assignment]) fields[assignment] = value;
  }

  if (overrides) {
    for (const [fieldKey, value] of Object.entries(overrides)) fields[fieldKey] = value;
  }

  return { fields, tagValues, noteEntries };
}

function fixLabel(field: ImportFieldDef): string {
  const short = field.label.toLowerCase();
  return `Fix ${short}`;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type CoercedValue = { value: unknown; raw: string; error?: string; fixLabel?: string };

/** Turns one raw text cell into the value that will actually be stored (an enum key, a number, a Date, ...), or an error if it can't be. */
export function coerceField(field: ImportFieldDef, raw: string): CoercedValue {
  const trimmed = raw.trim();
  if (!trimmed) {
    if (field.required) return { value: undefined, raw: trimmed, error: `Add ${field.label.toLowerCase()}`, fixLabel: fixLabel(field) };
    return { value: undefined, raw: trimmed };
  }

  switch (field.kind) {
    case "email":
      return EMAIL_RE.test(trimmed)
        ? { value: trimmed.toLowerCase(), raw: trimmed }
        : { value: undefined, raw: trimmed, error: "That email looks incomplete", fixLabel: fixLabel(field) };
    case "number": {
      const n = Number(trimmed.replace(/[,\s]/g, ""));
      return Number.isFinite(n) ? { value: n, raw: trimmed } : { value: undefined, raw: trimmed, error: "Enter a number", fixLabel: fixLabel(field) };
    }
    case "boolean":
      return { value: ["true", "yes", "y", "1"].includes(trimmed.toLowerCase()), raw: trimmed };
    case "date": {
      const d = new Date(trimmed);
      return Number.isNaN(d.getTime()) ? { value: undefined, raw: trimmed, error: "Enter a valid date", fixLabel: fixLabel(field) } : { value: d, raw: trimmed };
    }
    case "select": {
      const match = field.options?.find((o) => o.value.toLowerCase() === trimmed.toLowerCase() || o.label.toLowerCase() === trimmed.toLowerCase());
      return match ? { value: match.value, raw: trimmed } : { value: undefined, raw: trimmed, error: `Choose a valid ${field.label.toLowerCase()}`, fixLabel: fixLabel(field) };
    }
    default:
      return { value: trimmed, raw: trimmed };
  }
}

export type CoercedRow = { values: Record<string, CoercedValue>; errors: CellError[] };

export function coerceRow(entityType: ImportEntityTypeKey, fields: Record<string, string>): CoercedRow {
  const values: Record<string, CoercedValue> = {};
  const errors: CellError[] = [];
  for (const field of fieldsFor(entityType)) {
    const coerced = coerceField(field, fields[field.key] ?? "");
    values[field.key] = coerced;
    if (coerced.error) errors.push({ fieldKey: field.key, message: coerced.error });
  }
  return { values, errors };
}

async function detectDuplicate(workspaceId: string, entityType: ImportEntityTypeKey, fields: Record<string, string>): Promise<DuplicateCandidate | undefined> {
  switch (entityType) {
    case "PERSON": {
      if (!fields.firstName || !fields.lastName) return undefined;
      const matches = await findPersonDuplicates(workspaceId, { firstName: fields.firstName, lastName: fields.lastName, primaryEmail: fields.primaryEmail || null });
      const best = matches[0];
      return best ? { id: best.id, label: `${best.firstName} ${best.lastName}`, reason: best.reason } : undefined;
    }
    case "ORGANIZATION": {
      if (!fields.name) return undefined;
      const matches = await findOrganizationDuplicates(workspaceId, { name: fields.name, website: fields.website || null });
      const best = matches[0];
      return best ? { id: best.id, label: best.name, reason: best.reason } : undefined;
    }
    case "OPPORTUNITY": {
      if (!fields.hiringOrganizationId) return undefined;
      const org = await findOrganizationMatch(workspaceId, fields.hiringOrganizationId);
      if (!org) return undefined;
      const matches = await findOpportunityDuplicates(workspaceId, { hiringOrganizationId: org.id, potentialRoleTitle: fields.potentialRoleTitle, name: fields.name });
      const best = matches[0];
      return best ? { id: best.id, label: best.name, reason: best.reason } : undefined;
    }
    case "MANDATE": {
      if (!fields.hiringOrganizationId || !fields.title) return undefined;
      const org = await findOrganizationMatch(workspaceId, fields.hiringOrganizationId);
      if (!org) return undefined;
      const matches = await findMandateDuplicates(workspaceId, { hiringOrganizationId: org.id, title: fields.title });
      const best = matches[0];
      return best ? { id: best.id, label: best.title, reason: best.reason } : undefined;
    }
    default:
      return undefined;
  }
}

/** Builds the Step 3 preview row: mapping applied, cells validated, and (read-only) duplicate matched. Shared by the review screen and by the final run so both agree on which rows are "ready" to import. */
export async function buildRowPreview(
  workspaceId: string,
  entityType: ImportEntityTypeKey,
  mapping: ColumnMapping,
  raw: Record<string, string>,
  rowIndex: number,
  overrides?: Record<string, string>,
): Promise<RowPreview> {
  const mapped = mapRawRow(mapping, raw, overrides);
  const { errors } = coerceRow(entityType, mapped.fields);
  const duplicate = errors.length === 0 ? await detectDuplicate(workspaceId, entityType, mapped.fields) : undefined;

  return {
    rowIndex,
    fields: mapped.fields,
    raw,
    status: errors.length > 0 ? "fixing" : duplicate ? "duplicate" : "ready",
    errors,
    duplicate,
  };
}
