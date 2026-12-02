"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { fieldsFor, SPECIAL_FIELDS } from "@/lib/import/fields";
import type { ColumnMapping, ColumnMatch, ImportEntityTypeKey } from "@/lib/import/types";

export function Step2Match({
  entityType,
  filename,
  totalRows,
  matches,
  onBack,
  onContinue,
  saving,
}: {
  entityType: ImportEntityTypeKey;
  filename: string;
  totalRows: number;
  matches: ColumnMatch[];
  onBack: () => void;
  onContinue: (mapping: ColumnMapping) => void;
  saving: boolean;
}) {
  const [draft, setDraft] = useState<ColumnMapping>(() => Object.fromEntries(matches.map((m) => [m.column, m.fieldKey ?? ""])));
  const fields = fieldsFor(entityType);

  const { matchedCount, toChooseCount, skippedCount } = useMemo(() => {
    let matched = 0;
    let toChoose = 0;
    let skipped = 0;
    for (const m of matches) {
      const value = draft[m.column] ?? "";
      if (value === "") toChoose++;
      else if (value === SPECIAL_FIELDS.SKIP) skipped++;
      else matched++;
    }
    return { matchedCount: matched, toChooseCount: toChoose, skippedCount: skipped };
  }, [draft, matches]);

  const allChosen = matches.every((m) => (draft[m.column] ?? "") !== "");

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] bg-[var(--color-canvas)] text-[10px] font-medium text-[var(--color-ink-subtle)]">CSV</div>
          <div>
            <p className="text-[13.5px] text-[var(--color-ink)]">{filename}</p>
            <p className="text-xs text-[var(--color-ink-subtle)]">
              {totalRows} rows · {matches.length} columns
            </p>
          </div>
        </div>
        <p className="text-xs text-[var(--color-ink-subtle)]">
          {matchedCount} matched · {toChooseCount} to choose · {skippedCount} skipped
        </p>
      </div>

      <div className="overflow-hidden rounded-lg border border-[var(--color-border)]">
        <div className="grid grid-cols-[1fr_1fr_1.2fr_28px] gap-4 border-b border-[var(--color-border)] bg-[var(--color-canvas)] px-5 py-2.5 text-xs font-medium text-[var(--color-ink-subtle)]">
          <span>Your column</span>
          <span>First row</span>
          <span>Atlas field</span>
          <span />
        </div>
        {matches.map((m) => {
          const value = draft[m.column] ?? "";
          const unmatched = value === "";
          return (
            <div
              key={m.column}
              className={cn(
                "grid grid-cols-[1fr_1fr_1.2fr_28px] items-center gap-4 border-b border-[var(--color-border)] px-5 py-3 last:border-b-0",
                unmatched && "bg-[var(--color-status-warning-bg)]",
              )}
            >
              <span className="truncate text-[13.5px] text-[var(--color-ink)]">{m.column}</span>
              <span className="truncate text-[13.5px] text-[var(--color-ink-subtle)]">{m.firstValue || "·"}</span>
              <Select value={value || undefined} onValueChange={(v) => setDraft((prev) => ({ ...prev, [m.column]: v }))}>
                <SelectTrigger className="h-9">
                  <SelectValue placeholder="Choose a field" />
                </SelectTrigger>
                <SelectContent>
                  {fields.map((f) => (
                    <SelectItem key={f.key} value={f.key}>
                      {f.label}
                    </SelectItem>
                  ))}
                  <SelectItem value={SPECIAL_FIELDS.TAG}>Add as a tag</SelectItem>
                  <SelectItem value={SPECIAL_FIELDS.NOTE}>Add to notes</SelectItem>
                  <SelectItem value={SPECIAL_FIELDS.SKIP}>Don&apos;t import</SelectItem>
                </SelectContent>
              </Select>
              {unmatched ? (
                <AlertTriangle className="h-4 w-4 text-[var(--color-status-warning-ink)]" aria-label="No match" />
              ) : (
                <Check className="h-4 w-4 text-[var(--color-status-success-ink)]" aria-label="Matched" />
              )}
            </div>
          );
        })}
      </div>

      <div className="flex items-center justify-between pt-1">
        <Button type="button" variant="secondary" onClick={onBack} disabled={saving}>
          Back
        </Button>
        <Button type="button" disabled={!allChosen || saving} onClick={() => onContinue(draft)}>
          {saving ? "Saving…" : "Continue"}
        </Button>
      </div>
    </div>
  );
}
