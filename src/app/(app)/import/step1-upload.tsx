"use client";

import { useRef, useState } from "react";
import { Upload, User, Building2, TrendingUp, Briefcase, Download, FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { ENTITY_LABELS, fieldsFor } from "@/lib/import/fields";
import { downloadTemplateAction } from "./actions";
import { downloadBase64File } from "./download-file";
import type { ImportEntityTypeKey } from "@/lib/import/types";

const TYPE_CARDS: { value: ImportEntityTypeKey; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { value: "PERSON", label: "People", icon: User },
  { value: "ORGANIZATION", label: "Organisations", icon: Building2 },
  { value: "OPPORTUNITY", label: "Opportunities", icon: TrendingUp },
  { value: "MANDATE", label: "Mandates", icon: Briefcase },
];

export function Step1Upload({
  entityType,
  onEntityTypeChange,
  onFileChosen,
  uploading,
  error,
}: {
  entityType: ImportEntityTypeKey;
  onEntityTypeChange: (value: ImportEntityTypeKey) => void;
  onFileChosen: (file: File) => void;
  uploading: boolean;
  error: string | null;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const plural = ENTITY_LABELS[entityType].plural;
  const columnCount = fieldsFor(entityType).length;
  const templateFilename = `${plural.charAt(0).toUpperCase()}${plural.slice(1)} template.csv`;

  function openFilePicker() {
    inputRef.current?.click();
  }

  function handleFiles(files: FileList | null) {
    const file = files?.[0];
    if (file) onFileChosen(file);
  }

  async function handleDownloadTemplate(format: "csv" | "xlsx") {
    const result = await downloadTemplateAction(entityType, format);
    downloadBase64File(result.filename, result.mimeType, result.base64);
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h2 className="mb-3 text-[13.5px] font-medium text-[var(--color-ink)]">What are you importing?</h2>
        <div className="grid grid-cols-4 gap-2.5">
          {TYPE_CARDS.map((card) => {
            const selected = card.value === entityType;
            return (
              <button
                key={card.value}
                type="button"
                onClick={() => onEntityTypeChange(card.value)}
                className={cn(
                  "flex flex-col items-center gap-2 rounded-lg border px-4 py-5 text-[13.5px] transition-colors",
                  selected
                    ? "border-[var(--color-accent)] bg-[var(--color-ai-bg)] text-[var(--color-ink)]"
                    : "border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-ink2)] hover:border-[var(--color-border-strong)]",
                )}
              >
                <card.icon className="h-4 w-4" />
                {card.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
        <h3 className="mb-3 text-[13.5px] font-medium text-[var(--color-ink)]">File</h3>
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            handleFiles(e.dataTransfer.files);
          }}
          className={cn(
            "flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed px-6 py-10 text-center transition-colors",
            dragOver ? "border-[var(--color-accent)] bg-[var(--color-ai-bg)]" : "border-[var(--color-border-strong)]",
          )}
        >
          <Upload className="h-5 w-5 text-[var(--color-ink-subtle)]" />
          <p className="text-[13.5px] text-[var(--color-ink)]">Drop a CSV or Excel file</p>
          <Button type="button" variant="secondary" size="sm" onClick={openFilePicker} disabled={uploading}>
            {uploading ? "Uploading…" : "Choose file"}
          </Button>
          <input ref={inputRef} type="file" accept=".csv,.xlsx,.xls,text/csv" className="hidden" onChange={(e) => handleFiles(e.target.files)} />
        </div>
        {error ? <p className="mt-3 text-sm text-[var(--color-status-danger-ink)]">{error}</p> : null}

        <div className="mt-4 flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] bg-[var(--color-canvas)] text-[10px] font-medium text-[var(--color-ink-subtle)]">CSV</div>
            <div className="min-w-0">
              <p className="truncate text-[13.5px] text-[var(--color-ink)]">{templateFilename}</p>
              <p className="text-xs text-[var(--color-ink-subtle)]">{columnCount} columns</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="ghost" size="sm">
                  <Download className="h-3.5 w-3.5" />
                  Download template
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => handleDownloadTemplate("csv")}>CSV</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => handleDownloadTemplate("xlsx")}>Excel (with allowed values)</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button type="button" variant="ghost" size="sm" onClick={openFilePicker} disabled={uploading}>
              <FileSpreadsheet className="h-3.5 w-3.5" />
              From Pipedrive
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
