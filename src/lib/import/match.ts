import "server-only";
import { createHash } from "crypto";
import { levenshteinSimilarity } from "@/lib/normalize";
import { fieldsFor } from "@/lib/import/fields";
import { synonymsFor } from "@/lib/import/synonyms";
import type { ColumnMatch, ImportEntityTypeKey } from "@/lib/import/types";

/** A confident auto-match (exact, after normalising) still counts as a real match even with small spelling/casing differences -- this is the fuzzy floor for those. */
const FUZZY_MATCH_THRESHOLD = 0.82;

export function normalizeHeader(value: string): string {
  return value
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function camelToWords(key: string): string {
  return key.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase();
}

function candidatesFor(entityType: ImportEntityTypeKey, fieldKey: string, fieldLabel: string): string[] {
  return [normalizeHeader(fieldLabel), normalizeHeader(camelToWords(fieldKey)), ...synonymsFor(entityType, fieldKey).map(normalizeHeader)];
}

/** Auto-matches each uploaded column to the Atlas field it most likely means, by exact name first, then common synonyms (incl. Pipedrive's own export names), then a fuzzy fallback for near-miss spelling/casing. Unmatched columns come back with fieldKey null so Step 2 can highlight them. */
export function matchColumns(entityType: ImportEntityTypeKey, headers: string[], firstRow: Record<string, string> | undefined): ColumnMatch[] {
  const fields = fieldsFor(entityType);

  return headers.map((column) => {
    const normalizedHeader = normalizeHeader(column);
    let bestFieldKey: string | null = null;
    let bestScore = 0;

    for (const field of fields) {
      const candidates = candidatesFor(entityType, field.key, field.label);
      for (const candidate of candidates) {
        if (!candidate) continue;
        const score = candidate === normalizedHeader ? 1 : levenshteinSimilarity(normalizedHeader, candidate);
        if (score > bestScore) {
          bestScore = score;
          bestFieldKey = field.key;
        }
      }
    }

    const confident = bestScore >= FUZZY_MATCH_THRESHOLD;
    return {
      column,
      firstValue: firstRow?.[column] ?? "",
      fieldKey: confident ? bestFieldKey : null,
      confident,
    };
  });
}

/**
 * A stable signature for a file's header row, so re-uploading a spreadsheet
 * with the same column layout can find the ImportMapping saved last time
 * and skip straight to Review. Case/whitespace-insensitive but order and
 * column names otherwise matter, matching "the same layout" literally.
 */
export function headerSignature(headers: string[]): string {
  const normalized = headers.map((h) => h.trim().toLowerCase()).join("␟");
  return createHash("sha256").update(normalized).digest("hex");
}
