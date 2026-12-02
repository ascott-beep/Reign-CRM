import type { ImportEntityType } from "@prisma/client";

/** Re-exported under a local name so field catalogs etc. don't need to import the Prisma enum type directly. */
export type ImportEntityTypeKey = ImportEntityType;

export type ParsedFile = {
  headers: string[];
  rows: Record<string, string>[];
};

/** One column's auto-match result, before the user confirms it on Step 2. */
export type ColumnMatch = {
  column: string;
  firstValue: string;
  fieldKey: string | null;
  confident: boolean;
};

/** The confirmed mapping saved on Step 2 (and persisted as an ImportMapping). Keyed by the file's column name. */
export type ColumnMapping = Record<string, string>;

export type RowStatus = "ready" | "duplicate" | "fixing";

export type DuplicateChoice = "merge" | "skip" | "create";

export type CellError = { fieldKey: string; message: string };

export type DuplicateCandidate = {
  id: string;
  label: string;
  reason: string;
};

export type RowPreview = {
  /** 0-based index into the data rows (header excluded) -- stable across the wizard. */
  rowIndex: number;
  /** Values after mapping, keyed by Atlas field key (special-field columns excluded). */
  fields: Record<string, string>;
  /** Raw file values keyed by column name, for "Compare" and the skipped-rows download. */
  raw: Record<string, string>;
  status: RowStatus;
  errors: CellError[];
  duplicate?: DuplicateCandidate;
};
