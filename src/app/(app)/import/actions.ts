"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUser, canMutate, PermissionError } from "@/lib/permissions";
import { storeFile, readFileFromStorage, generateStorageKey } from "@/lib/storage";
import { parseSpreadsheet } from "@/lib/import/file-parse";
import { matchColumns, headerSignature } from "@/lib/import/match";
import { buildCsvTemplate, buildXlsxTemplate } from "@/lib/import/template";
import { buildRowPreview } from "@/lib/import/row-engine";
import { runImportChunk, type CreatedIdsBucket } from "@/lib/import/run";
import { toCsv } from "@/lib/csv";
import { writeAuditLog } from "@/lib/audit";
import { ENTITY_LABELS } from "@/lib/import/fields";
import { canUndoJob } from "@/lib/import/undo";
import type { ColumnMapping, ColumnMatch, DuplicateChoice, ImportEntityTypeKey, RowPreview } from "@/lib/import/types";

const CHUNK_SIZE = 25;

async function getOwnedJob(jobId: string, workspaceId: string) {
  const job = await prisma.importJob.findFirst({ where: { id: jobId, workspaceId } });
  if (!job) throw new Error("That import could not be found.");
  return job;
}

export type StartImportResult =
  | { skipToReview: true; jobId: string; headers: string[]; totalRows: number }
  | { skipToReview: false; jobId: string; headers: string[]; totalRows: number; matches: ColumnMatch[] };

/** Step 1 "Choose file"/drop -- stores the file, parses its header row, and either finds a saved ImportMapping for this exact layout (skip straight to Review) or auto-matches columns for Step 2. */
export async function startImportAction(entityType: ImportEntityTypeKey, formData: FormData): Promise<StartImportResult> {
  const user = await requireUser();
  if (!canMutate(user.role)) throw new PermissionError();

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) throw new Error("Choose a CSV or Excel file.");
  if (file.size > 20 * 1024 * 1024) throw new Error("That file is larger than the 20MB limit.");

  const buffer = Buffer.from(await file.arrayBuffer());
  const parsed = parseSpreadsheet(buffer, file.name, file.type);
  if (parsed.headers.length === 0) throw new Error("Couldn't read a header row from that file.");
  if (parsed.rows.length === 0) throw new Error("That file has no data rows.");
  if (parsed.rows.length > 5000) throw new Error("Import is limited to 5000 rows at a time.");

  const storageKey = generateStorageKey(file.name);
  await storeFile(storageKey, buffer, file.type || "application/octet-stream");

  const signature = headerSignature(parsed.headers);
  const savedMapping = await prisma.importMapping.findUnique({
    where: { workspaceId_entityType_headerSignature: { workspaceId: user.workspaceId, entityType, headerSignature: signature } },
  });

  const job = await prisma.importJob.create({
    data: {
      workspaceId: user.workspaceId,
      entityType,
      status: savedMapping ? "READY" : "VALIDATING",
      originalFilename: file.name,
      storageKey,
      columnMapping: savedMapping ? (savedMapping.mapping as object) : undefined,
      totalRows: parsed.rows.length,
      createdById: user.id,
    },
  });

  if (savedMapping) {
    return { skipToReview: true, jobId: job.id, headers: parsed.headers, totalRows: parsed.rows.length };
  }
  const matches = matchColumns(entityType, parsed.headers, parsed.rows[0]);
  return { skipToReview: false, jobId: job.id, headers: parsed.headers, totalRows: parsed.rows.length, matches };
}

/** Step 2 "Continue" -- persists the confirmed mapping on the job and saves it as an ImportMapping keyed by this file's header signature, so the same layout skips Match columns next time. */
export async function saveMappingAction(jobId: string, mapping: ColumnMapping): Promise<void> {
  const user = await requireUser();
  if (!canMutate(user.role)) throw new PermissionError();
  const job = await getOwnedJob(jobId, user.workspaceId);

  const buffer = await readFileFromStorage(job.storageKey);
  const parsed = parseSpreadsheet(buffer, job.originalFilename, "");
  const missing = parsed.headers.filter((h) => !mapping[h]);
  if (missing.length > 0) throw new Error(`Choose a field for every column (missing: ${missing.join(", ")}).`);

  await prisma.importJob.update({ where: { id: job.id }, data: { columnMapping: mapping as object, status: "READY" } });

  const signature = headerSignature(parsed.headers);
  await prisma.importMapping.upsert({
    where: { workspaceId_entityType_headerSignature: { workspaceId: user.workspaceId, entityType: job.entityType, headerSignature: signature } },
    update: { mapping: mapping as object },
    create: { workspaceId: user.workspaceId, entityType: job.entityType, headerSignature: signature, mapping: mapping as object },
  });
}

export type ReviewData = { entityType: ImportEntityTypeKey; originalFilename: string; rows: RowPreview[] };

/** Builds the Step 3 preview for every row: mapping applied, cells validated, duplicates matched. Read-only. */
export async function getReviewDataAction(jobId: string): Promise<ReviewData> {
  const user = await requireUser();
  const job = await getOwnedJob(jobId, user.workspaceId);
  if (!job.columnMapping) throw new Error("This import has no column mapping yet.");

  const buffer = await readFileFromStorage(job.storageKey);
  const parsed = parseSpreadsheet(buffer, job.originalFilename, "");
  const mapping = job.columnMapping as ColumnMapping;

  const rows: RowPreview[] = [];
  const BATCH = 10;
  for (let i = 0; i < parsed.rows.length; i += BATCH) {
    const slice = parsed.rows.slice(i, i + BATCH);
    const previews = await Promise.all(slice.map((raw, j) => buildRowPreview(user.workspaceId, job.entityType, mapping, raw, i + j)));
    rows.push(...previews);
  }

  return { entityType: job.entityType, originalFilename: job.originalFilename, rows };
}

/** Re-validates a single row after an inline fix on Step 3, without touching the rest. */
export async function revalidateRowAction(
  jobId: string,
  rowIndex: number,
  raw: Record<string, string>,
  overrides: Record<string, string>,
): Promise<RowPreview> {
  const user = await requireUser();
  const job = await getOwnedJob(jobId, user.workspaceId);
  if (!job.columnMapping) throw new Error("This import has no column mapping yet.");
  return buildRowPreview(user.workspaceId, job.entityType, job.columnMapping as ColumnMapping, raw, rowIndex, overrides);
}

type RunState = {
  rowIndexesToImport: number[];
  duplicateChoices: Record<number, DuplicateChoice>;
  overrides: Record<number, Record<string, string>>;
};

/** "Import N people" -- records which rows will actually be attempted (everything except rows still needing fixing), the user's merge/skip/add-new choices and any inline fixes, then flips the job into IMPORTING so the client can start calling runImportChunkAction. */
export async function prepareRunAction(
  jobId: string,
  rowIndexesToImport: number[],
  duplicateChoices: Record<number, DuplicateChoice>,
  overrides: Record<number, Record<string, string>>,
): Promise<{ totalRows: number }> {
  const user = await requireUser();
  if (!canMutate(user.role)) throw new PermissionError();
  const job = await getOwnedJob(jobId, user.workspaceId);

  const state: RunState = { rowIndexesToImport, duplicateChoices, overrides };
  await prisma.importJob.update({
    where: { id: job.id },
    data: {
      status: "IMPORTING",
      totalRows: rowIndexesToImport.length,
      processedRows: 0,
      successRows: 0,
      errorRows: 0,
      createdIds: {},
      duplicateChoices: state as object,
    },
  });
  return { totalRows: rowIndexesToImport.length };
}

export type RunChunkResult = { processedRows: number; totalRows: number; successRows: number; errorRows: number; done: boolean };

/**
 * Processes the next bounded chunk of rows and persists progress -- called
 * repeatedly from the client (see Part C's "Running" notes) to drive a real
 * progress bar without needing separate queue/worker infrastructure. Safe
 * to call again after an interruption: it always resumes from
 * `processedRows`.
 */
export async function runImportChunkAction(jobId: string): Promise<RunChunkResult> {
  const user = await requireUser();
  if (!canMutate(user.role)) throw new PermissionError();
  const job = await getOwnedJob(jobId, user.workspaceId);

  if (job.status === "COMPLETED") {
    return { processedRows: job.processedRows, totalRows: job.totalRows, successRows: job.successRows, errorRows: job.errorRows, done: true };
  }
  if (job.status !== "IMPORTING" || !job.columnMapping || !job.duplicateChoices) {
    throw new Error("This import isn't ready to run.");
  }

  const state = job.duplicateChoices as unknown as RunState;
  const buffer = await readFileFromStorage(job.storageKey);
  const parsed = parseSpreadsheet(buffer, job.originalFilename, "");

  const sliceIndexes = state.rowIndexesToImport.slice(job.processedRows, job.processedRows + CHUNK_SIZE);
  const rows = sliceIndexes.map((rowIndex) => ({ rowIndex, raw: parsed.rows[rowIndex] ?? {} }));

  const createdIds = (job.createdIds as CreatedIdsBucket | null) ?? {};
  const { successCount, errorCount } = await runImportChunk(
    user.workspaceId,
    user.id,
    job.entityType,
    job.columnMapping as ColumnMapping,
    rows,
    state.duplicateChoices,
    state.overrides,
    createdIds,
  );

  const processedRows = job.processedRows + rows.length;
  const done = processedRows >= job.totalRows;

  const updated = await prisma.importJob.update({
    where: { id: job.id },
    data: {
      processedRows,
      successRows: job.successRows + successCount,
      errorRows: job.errorRows + errorCount,
      createdIds: createdIds as object,
      status: done ? "COMPLETED" : "IMPORTING",
    },
  });

  if (done) {
    await writeAuditLog({
      workspaceId: user.workspaceId,
      actorId: user.id,
      entityType: "ImportJob",
      entityId: job.id,
      action: "CREATE",
      changedFields: { entityType: job.entityType, successRows: updated.successRows, errorRows: updated.errorRows },
    });
    revalidatePath("/import");
    revalidatePath("/people");
    revalidatePath("/organisations");
    revalidatePath("/opportunities");
    revalidatePath("/mandates");
  }

  return { processedRows: updated.processedRows, totalRows: updated.totalRows, successRows: updated.successRows, errorRows: updated.errorRows, done };
}

/** Deletes exactly the records this run created (never a merge target), once, within 7 days, for an admin or the person who ran it. */
export async function undoImportAction(jobId: string): Promise<void> {
  const user = await requireUser();
  if (!canMutate(user.role)) throw new PermissionError();
  const job = await getOwnedJob(jobId, user.workspaceId);

  if (!canUndoJob(job, user)) {
    throw new Error("This import can no longer be undone.");
  }

  const createdIds = (job.createdIds as CreatedIdsBucket | null) ?? {};
  // Dependency order: records that reference an organisation are removed before the organisation itself.
  if (createdIds.Opportunity?.length) await prisma.opportunity.deleteMany({ where: { id: { in: createdIds.Opportunity }, workspaceId: user.workspaceId } });
  if (createdIds.Mandate?.length) await prisma.mandate.deleteMany({ where: { id: { in: createdIds.Mandate }, workspaceId: user.workspaceId } });
  if (createdIds.Person?.length) await prisma.person.deleteMany({ where: { id: { in: createdIds.Person }, workspaceId: user.workspaceId } });
  if (createdIds.Organization?.length) await prisma.organization.deleteMany({ where: { id: { in: createdIds.Organization }, workspaceId: user.workspaceId } });

  await prisma.importJob.update({ where: { id: job.id }, data: { undoneAt: new Date() } });

  await writeAuditLog({
    workspaceId: user.workspaceId,
    actorId: user.id,
    entityType: "ImportJob",
    entityId: job.id,
    action: "DELETE",
    changedFields: { undone: true, createdIds },
  });

  revalidatePath("/import");
  revalidatePath("/people");
  revalidatePath("/organisations");
  revalidatePath("/opportunities");
  revalidatePath("/mandates");
}

/** "Compare" -- a flat snapshot of the existing record's fields, shown side by side with the incoming row. */
export async function getExistingRecordAction(entityType: ImportEntityTypeKey, id: string): Promise<Record<string, string>> {
  const user = await requireUser();
  if (entityType === "PERSON") {
    const p = await prisma.person.findFirst({ where: { id, workspaceId: user.workspaceId } });
    if (!p) return {};
    return {
      firstName: p.firstName,
      lastName: p.lastName,
      primaryEmail: p.primaryEmail ?? "",
      primaryPhone: p.primaryPhone ?? "",
      currentTitle: p.headlineOverride ?? "",
      city: p.city ?? "",
      linkedinUrl: p.linkedinUrl ?? "",
    };
  }
  if (entityType === "ORGANIZATION") {
    const o = await prisma.organization.findFirst({ where: { id, workspaceId: user.workspaceId } });
    if (!o) return {};
    return { name: o.name, type: o.type, website: o.website ?? "", hqCity: o.hqCity ?? "", hqCountryCode: o.hqCountryCode ?? "" };
  }
  if (entityType === "OPPORTUNITY") {
    const op = await prisma.opportunity.findFirst({ where: { id, workspaceId: user.workspaceId }, include: { hiringOrganization: true } });
    if (!op) return {};
    return { name: op.name, hiringOrganizationId: op.hiringOrganization.name, potentialRoleTitle: op.potentialRoleTitle ?? "", stage: op.stage };
  }
  const m = await prisma.mandate.findFirst({ where: { id, workspaceId: user.workspaceId }, include: { hiringOrganization: true } });
  if (!m) return {};
  return { title: m.title, hiringOrganizationId: m.hiringOrganization.name, status: m.status, city: m.city ?? "" };
}

export type FileDownload = { filename: string; mimeType: string; base64: string };

/** "Download template" -- a real CSV, or an Excel file whose second sheet is "Allowed values". */
export async function downloadTemplateAction(entityType: ImportEntityTypeKey, format: "csv" | "xlsx"): Promise<FileDownload> {
  await requireUser();
  const plural = ENTITY_LABELS[entityType].plural;
  if (format === "csv") {
    const buffer = buildCsvTemplate(entityType);
    return { filename: `${plural} template.csv`, mimeType: "text/csv", base64: buffer.toString("base64") };
  }
  const buffer = buildXlsxTemplate(entityType);
  return { filename: `${plural} template.xlsx`, mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", base64: buffer.toString("base64") };
}

/** "Skipped rows.csv" -- the original uploaded columns, for just the rows still needing fixing when Import was clicked, so the user can fix and re-upload. */
export async function skippedRowsCsvAction(jobId: string, rowIndexes: number[]): Promise<FileDownload> {
  const user = await requireUser();
  const job = await getOwnedJob(jobId, user.workspaceId);
  const buffer = await readFileFromStorage(job.storageKey);
  const parsed = parseSpreadsheet(buffer, job.originalFilename, "");

  const rows = rowIndexes.map((i) => parsed.rows[i]).filter((r): r is Record<string, string> => Boolean(r));
  const csv = toCsv(rows, parsed.headers);
  return { filename: "Skipped rows.csv", mimeType: "text/csv", base64: Buffer.from(csv, "utf8").toString("base64") };
}
