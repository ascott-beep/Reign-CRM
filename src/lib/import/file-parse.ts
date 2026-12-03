import "server-only";
import { parse } from "csv-parse/sync";
import * as XLSX from "xlsx";
import type { ParsedFile } from "@/lib/import/types";

function isExcel(filename: string, mimeType: string): boolean {
  return /\.xlsx?$/i.test(filename) || mimeType.includes("spreadsheetml") || mimeType === "application/vnd.ms-excel";
}

function gridToParsedFile(grid: string[][]): ParsedFile {
  if (grid.length === 0) return { headers: [], rows: [] };
  const headers = grid[0]!.map((h) => String(h ?? "").trim());
  const rows = grid
    .slice(1)
    .filter((r) => r.some((cell) => String(cell ?? "").trim() !== ""))
    .map((r) => {
      const row: Record<string, string> = {};
      headers.forEach((h, i) => {
        row[h] = String(r[i] ?? "").trim();
      });
      return row;
    });
  return { headers, rows };
}

/** Parses an uploaded CSV or Excel (.xlsx/.xls) file into a header row and data rows, both as plain strings so the rest of the pipeline doesn't need to care which format it came from. */
export function parseSpreadsheet(buffer: Buffer, filename: string, mimeType: string): ParsedFile {
  if (isExcel(filename, mimeType)) {
    const workbook = XLSX.read(buffer, { type: "buffer", cellDates: true });
    const sheetName = workbook.SheetNames[0];
    if (!sheetName) return { headers: [], rows: [] };
    const sheet = workbook.Sheets[sheetName]!;
    const grid = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1, raw: false, defval: "" });
    return gridToParsedFile(grid.map((r) => r.map((c) => String(c ?? ""))));
  }

  const content = buffer.toString("utf8");
  const grid = parse(content, { skip_empty_lines: true, trim: true, relax_column_count: true }) as string[][];
  return gridToParsedFile(grid);
}
