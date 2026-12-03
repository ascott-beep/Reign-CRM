"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { useToast } from "@/components/shell/toast-provider";
import { findField, ENTITY_LABELS } from "@/lib/import/fields";
import { revalidateRowAction, prepareRunAction, runImportChunkAction, skippedRowsCsvAction, undoImportAction } from "./actions";
import { downloadBase64File } from "./download-file";
import { CompareDialog } from "./compare-dialog";
import type { DuplicateChoice, ImportEntityTypeKey, RowPreview } from "@/lib/import/types";

type Column = { header: string; fieldKey: string | null; render: (row: RowPreview) => string };

const COLUMNS: Record<ImportEntityTypeKey, Column[]> = {
  PERSON: [
    { header: "Name", fieldKey: null, render: (r) => `${r.fields.firstName ?? ""} ${r.fields.lastName ?? ""}`.trim() },
    { header: "Email", fieldKey: "primaryEmail", render: (r) => r.fields.primaryEmail ?? "" },
    { header: "Current role", fieldKey: "currentTitle", render: (r) => r.fields.currentTitle ?? "" },
    { header: "Company", fieldKey: "currentOrganizationOverrideId", render: (r) => r.fields.currentOrganizationOverrideId ?? "" },
  ],
  ORGANIZATION: [
    { header: "Name", fieldKey: "name", render: (r) => r.fields.name ?? "" },
    { header: "Type", fieldKey: "type", render: (r) => r.fields.type ?? "" },
    { header: "Website", fieldKey: "website", render: (r) => r.fields.website ?? "" },
    { header: "City", fieldKey: "hqCity", render: (r) => r.fields.hqCity ?? "" },
  ],
  OPPORTUNITY: [
    { header: "Role", fieldKey: "potentialRoleTitle", render: (r) => r.fields.potentialRoleTitle ?? "" },
    { header: "Client", fieldKey: "hiringOrganizationId", render: (r) => r.fields.hiringOrganizationId ?? "" },
    { header: "Owner", fieldKey: "ownerId", render: (r) => r.fields.ownerId ?? "" },
    { header: "Fee", fieldKey: "estimatedFeeAmount", render: (r) => r.fields.estimatedFeeAmount ?? "" },
  ],
  MANDATE: [
    { header: "Title", fieldKey: "title", render: (r) => r.fields.title ?? "" },
    { header: "Client", fieldKey: "hiringOrganizationId", render: (r) => r.fields.hiringOrganizationId ?? "" },
    { header: "Owner", fieldKey: "ownerId", render: (r) => r.fields.ownerId ?? "" },
    { header: "Seniority", fieldKey: "seniority", render: (r) => r.fields.seniority ?? "" },
  ],
};

type Filter = "all" | "ready" | "fixing" | "duplicate";
const FILTER_LABEL: Record<Filter, string> = { all: "All", ready: "Ready", fixing: "Need fixing", duplicate: "Already in Atlas" };

const ENTITY_LIST_PATH: Record<ImportEntityTypeKey, string> = {
  PERSON: "/people",
  ORGANIZATION: "/organisations",
  OPPORTUNITY: "/opportunities",
  MANDATE: "/mandates",
};

export function Step3Review({
  jobId,
  entityType,
  originalFilename,
  initialRows,
  onBack,
}: {
  jobId: string;
  entityType: ImportEntityTypeKey;
  originalFilename: string;
  initialRows: RowPreview[];
  onBack: () => void;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [rows, setRows] = useState<RowPreview[]>(initialRows);
  const [duplicateChoices, setDuplicateChoices] = useState<Record<number, DuplicateChoice>>(() =>
    Object.fromEntries(initialRows.filter((r) => r.status === "duplicate").map((r) => [r.rowIndex, "merge" as DuplicateChoice])),
  );
  const [overrides, setOverrides] = useState<Record<number, Record<string, string>>>({});
  const [filter, setFilter] = useState<Filter>(() => (initialRows.some((r) => r.status === "fixing") ? "fixing" : "all"));
  const [compareRow, setCompareRow] = useState<RowPreview | null>(null);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState({ processedRows: 0, totalRows: 0, successRows: 0, errorRows: 0 });
  const [skippedForFixing, setSkippedForFixing] = useState<number[]>([]);
  const debounceRef = useRef<Record<number, ReturnType<typeof setTimeout>>>({});

  const columns = COLUMNS[entityType];
  const { plural } = ENTITY_LABELS[entityType];

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: rows.length, ready: 0, fixing: 0, duplicate: 0 };
    for (const r of rows) {
      if (r.status === "ready") c.ready++;
      else if (r.status === "fixing") c.fixing++;
      else c.duplicate++;
    }
    return c;
  }, [rows]);

  const visibleRows = rows.filter((r) => (filter === "all" ? true : filter === "ready" ? r.status === "ready" : filter === "fixing" ? r.status === "fixing" : r.status === "duplicate"));

  function applyFix(row: RowPreview, fieldKey: string, value: string) {
    const nextOverrides = { ...(overrides[row.rowIndex] ?? {}), [fieldKey]: value };
    setOverrides((prev) => ({ ...prev, [row.rowIndex]: nextOverrides }));

    // Reflect the typed value immediately; the error clears once the server confirms it now passes.
    setRows((prev) => prev.map((r) => (r.rowIndex === row.rowIndex ? { ...r, fields: { ...r.fields, [fieldKey]: value } } : r)));

    if (debounceRef.current[row.rowIndex]) clearTimeout(debounceRef.current[row.rowIndex]);
    debounceRef.current[row.rowIndex] = setTimeout(async () => {
      const updated = await revalidateRowAction(jobId, row.rowIndex, row.raw, nextOverrides);
      setRows((prev) => prev.map((r) => (r.rowIndex === row.rowIndex ? updated : r)));
      if (updated.status === "duplicate") {
        setDuplicateChoices((prev) => (prev[row.rowIndex] ? prev : { ...prev, [row.rowIndex]: "merge" }));
      }
    }, 300);
  }

  async function handleImport() {
    const toImport = rows.filter((r) => r.status !== "fixing");
    const fixingLeft = rows.filter((r) => r.status === "fixing").map((r) => r.rowIndex);
    setSkippedForFixing(fixingLeft);

    setRunning(true);
    const rowIndexesToImport = toImport.map((r) => r.rowIndex);
    await prepareRunAction(jobId, rowIndexesToImport, duplicateChoices, overrides);
    setProgress({ processedRows: 0, totalRows: rowIndexesToImport.length, successRows: 0, errorRows: 0 });

    let done = false;
    let last = { processedRows: 0, totalRows: rowIndexesToImport.length, successRows: 0, errorRows: 0, done: false };
    while (!done) {
      last = await runImportChunkAction(jobId);
      setProgress(last);
      done = last.done;
    }

    setRunning(false);
    router.refresh();
    const successLabel = `${last.successRows} ${last.successRows === 1 ? ENTITY_LABELS[entityType].singular : plural} imported`;
    const bodyParts = [
      last.errorRows > 0 ? `${last.errorRows} row${last.errorRows === 1 ? "" : "s"} failed to import` : null,
      fixingLeft.length > 0 ? `${fixingLeft.length} row${fixingLeft.length === 1 ? "" : "s"} skipped until fixed` : null,
    ].filter((part): part is string => part !== null);
    showToast({
      kind: last.successRows > 0 ? "undo" : "error",
      title: successLabel,
      body: bodyParts.length > 0 ? bodyParts.join(", ") : undefined,
      secondaryActionLabel: last.successRows > 0 ? "View" : undefined,
      onSecondaryAction: last.successRows > 0 ? () => router.push(ENTITY_LIST_PATH[entityType]) : undefined,
      actionLabel: last.successRows > 0 ? "Undo" : undefined,
      onAction:
        last.successRows > 0
          ? () => {
              // Undo is also available from the Recent imports panel; this keeps the toast's own action working right after a run.
              // Round 8 fixes #5 follow-up: this had no .catch() -- a rejected
              // undo (e.g. the 7-day window already closing) was an unhandled
              // promise rejection, so the button looked like it did nothing.
              undoImportAction(jobId)
                .then(() => router.refresh())
                .catch(() => {
                  showToast({
                    kind: "error",
                    title: "Couldn't undo the import. Try again.",
                    actionLabel: "Retry",
                    onAction: () => void undoImportAction(jobId).then(() => router.refresh()),
                  });
                });
            }
          : undefined,
    });
    // Round 8 fixes #5: go back to step 1 so this job can't be re-imported, and
    // so the Recent imports panel (and its own working Undo) is on screen right away.
    onBack();
  }

  async function handleDownloadSkipped() {
    const result = await skippedRowsCsvAction(jobId, skippedForFixing.length > 0 ? skippedForFixing : rows.filter((r) => r.status === "fixing").map((r) => r.rowIndex));
    downloadBase64File(result.filename, result.mimeType, result.base64);
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs text-[var(--color-ink-subtle)]">{originalFilename}</p>

      <div className="flex flex-wrap gap-2">
        {(["all", "ready", "fixing", "duplicate"] as Filter[]).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={cn(
              "rounded-full border px-3.5 py-1.5 text-[13px] transition-colors",
              filter === f ? "border-[var(--color-navy)] bg-[var(--color-navy)] text-[var(--color-navy-ink)]" : "border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-ink2)]",
            )}
          >
            {FILTER_LABEL[f]} {counts[f]}
          </button>
        ))}
      </div>

      <div className="overflow-hidden rounded-lg border border-[var(--color-border)]">
        <div className="grid grid-cols-[repeat(4,1fr)_220px] gap-4 border-b border-[var(--color-border)] bg-[var(--color-canvas)] px-5 py-2.5 text-xs font-medium text-[var(--color-ink-subtle)]">
          {columns.map((c) => (
            <span key={c.header}>{c.header}</span>
          ))}
          <span />
        </div>
        {visibleRows.length === 0 ? (
          <div className="px-5 py-8 text-center text-sm text-[var(--color-ink-subtle)]">No rows in this filter.</div>
        ) : (
          visibleRows.map((row) => (
            <RowLine
              key={row.rowIndex}
              row={row}
              columns={columns}
              entityType={entityType}
              duplicateChoice={duplicateChoices[row.rowIndex] ?? "merge"}
              onDuplicateChoiceChange={(choice) => setDuplicateChoices((prev) => ({ ...prev, [row.rowIndex]: choice }))}
              onCompare={() => setCompareRow(row)}
              onFix={applyFix}
            />
          ))
        )}
      </div>

      {running ? (
        <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] p-4">
          <p className="mb-2 text-[13.5px] text-[var(--color-ink)]">
            Importing… {progress.processedRows} of {progress.totalRows}
          </p>
          <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--color-canvas)]">
            <div
              className="h-full rounded-full bg-[var(--color-accent)] transition-[width]"
              style={{ width: `${progress.totalRows > 0 ? Math.round((progress.processedRows / progress.totalRows) * 100) : 0}%` }}
            />
          </div>
        </div>
      ) : null}

      <div className="flex items-center justify-between pt-1">
        <Button type="button" variant="secondary" onClick={onBack} disabled={running}>
          Back
        </Button>
        <div className="flex items-center gap-3">
          {counts.fixing > 0 ? (
            <>
              <span className="text-xs text-[var(--color-ink-subtle)]">
                {counts.fixing} row{counts.fixing === 1 ? "" : "s"} skipped until fixed
              </span>
              <button type="button" onClick={handleDownloadSkipped} className="text-xs font-medium text-[var(--color-accent)] hover:underline">
                Skipped rows.csv
              </button>
            </>
          ) : null}
          <Button type="button" disabled={running || counts.all - counts.fixing === 0} onClick={handleImport}>
            {running ? "Importing…" : `Import ${counts.all - counts.fixing} ${counts.all - counts.fixing === 1 ? ENTITY_LABELS[entityType].singular : plural}`}
          </Button>
        </div>
      </div>

      {compareRow?.duplicate ? (
        <CompareDialog
          key={compareRow.rowIndex}
          open={Boolean(compareRow)}
          onOpenChange={(open) => !open && setCompareRow(null)}
          entityType={entityType}
          existingId={compareRow.duplicate.id}
          existingLabel={compareRow.duplicate.label}
          incoming={compareRow.fields}
        />
      ) : null}
    </div>
  );
}

function RowLine({
  row,
  columns,
  entityType,
  duplicateChoice,
  onDuplicateChoiceChange,
  onCompare,
  onFix,
}: {
  row: RowPreview;
  columns: Column[];
  entityType: ImportEntityTypeKey;
  duplicateChoice: DuplicateChoice;
  onDuplicateChoiceChange: (choice: DuplicateChoice) => void;
  onCompare: () => void;
  onFix: (row: RowPreview, fieldKey: string, value: string) => void;
}) {
  const errorByField = new Map(row.errors.map((e) => [e.fieldKey, e]));
  const unplacedErrors = row.errors.filter((e) => !columns.some((c) => c.fieldKey === e.fieldKey));

  return (
    <div className="grid grid-cols-[repeat(4,1fr)_220px] items-center gap-4 border-b border-[var(--color-border)] px-5 py-3 last:border-b-0">
      {columns.map((c) => {
        const error = c.fieldKey ? errorByField.get(c.fieldKey) : undefined;
        if (error && c.fieldKey) {
          const field = findField(entityType, c.fieldKey);
          if (field?.kind === "select") {
            return (
              <Select key={c.header} value={row.fields[c.fieldKey] || undefined} onValueChange={(v) => onFix(row, c.fieldKey!, v)}>
                <SelectTrigger className="h-8 border-[var(--color-status-danger-ink)]">
                  <SelectValue placeholder={`Choose ${field.label.toLowerCase()}`} />
                </SelectTrigger>
                <SelectContent>
                  {field.options?.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            );
          }
          return (
            <Input
              key={c.header}
              defaultValue={row.fields[c.fieldKey] || ""}
              onChange={(e) => onFix(row, c.fieldKey!, e.target.value)}
              className="h-8 border-[var(--color-status-danger-ink)] text-[13px]"
            />
          );
        }
        return (
          <span key={c.header} className="truncate text-[13.5px] text-[var(--color-ink)]">
            {c.render(row)}
          </span>
        );
      })}

      <div className="flex items-center justify-end gap-2">
        {row.status === "ready" ? (
          <Badge tone="success">Ready</Badge>
        ) : row.status === "duplicate" ? (
          <>
            <Select value={duplicateChoice} onValueChange={(v) => onDuplicateChoiceChange(v as DuplicateChoice)}>
              <SelectTrigger className="h-8 w-[110px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="merge">Merge</SelectItem>
                <SelectItem value="skip">Skip</SelectItem>
                <SelectItem value="create">Add as new</SelectItem>
              </SelectContent>
            </Select>
            <button type="button" onClick={onCompare} className="shrink-0 text-xs font-medium text-[var(--color-accent)] hover:underline">
              Compare
            </button>
          </>
        ) : (
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            {row.errors.map((e) => (
              <Badge key={e.fieldKey} tone="danger">
                {findField(entityType, e.fieldKey)?.label ? `Fix ${findField(entityType, e.fieldKey)!.label.toLowerCase()}` : "Fix"}
              </Badge>
            ))}
            {unplacedErrors.map((e) => {
              const field = findField(entityType, e.fieldKey);
              if (!field) return null;
              return field.kind === "select" ? (
                <Select key={e.fieldKey} value={row.fields[e.fieldKey] || undefined} onValueChange={(v) => onFix(row, e.fieldKey, v)}>
                  <SelectTrigger className="h-8 w-[130px] border-[var(--color-status-danger-ink)]">
                    <SelectValue placeholder={`Choose ${field.label.toLowerCase()}`} />
                  </SelectTrigger>
                  <SelectContent>
                    {field.options?.map((o) => (
                      <SelectItem key={o.value} value={o.value}>
                        {o.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  key={e.fieldKey}
                  defaultValue={row.fields[e.fieldKey] || ""}
                  onChange={(ev) => onFix(row, e.fieldKey, ev.target.value)}
                  className="h-8 w-[130px] border-[var(--color-status-danger-ink)] text-[13px]"
                />
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
