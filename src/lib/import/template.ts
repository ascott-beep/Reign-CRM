import "server-only";
import * as XLSX from "xlsx";
import { stringify } from "csv-stringify/sync";
import { fieldsFor, ENTITY_LABELS } from "@/lib/import/fields";
import type { ImportEntityTypeKey } from "@/lib/import/types";

function sheetTitleFor(entityType: ImportEntityTypeKey): string {
  const { plural } = ENTITY_LABELS[entityType];
  return plural.charAt(0).toUpperCase() + plural.slice(1);
}

/** "Download template" (CSV): one column per real form field, header row only, same labels and order as the field picker. */
export function buildCsvTemplate(entityType: ImportEntityTypeKey): Buffer {
  const headers = fieldsFor(entityType).map((f) => f.label);
  const csv = stringify([headers]);
  return Buffer.from(csv, "utf8");
}

/** "Download template" (Excel): same header row, plus a second "Allowed values" sheet listing the valid options for every dropdown field. */
export function buildXlsxTemplate(entityType: ImportEntityTypeKey): Buffer {
  const fields = fieldsFor(entityType);
  const headerSheet = XLSX.utils.aoa_to_sheet([fields.map((f) => f.label)]);

  const allowedValuesRows: string[][] = [["Field", "Allowed values"]];
  for (const field of fields) {
    if (field.options && field.options.length > 0) {
      allowedValuesRows.push([field.label, field.options.map((o) => o.label).join(", ")]);
    }
  }
  const allowedValuesSheet = XLSX.utils.aoa_to_sheet(allowedValuesRows);

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, headerSheet, sheetTitleFor(entityType));
  XLSX.utils.book_append_sheet(workbook, allowedValuesSheet, "Allowed values");

  return XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
