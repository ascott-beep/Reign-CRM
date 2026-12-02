"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { undoImportAction } from "./actions";
import { ENTITY_LABELS } from "@/lib/import/fields";
import { formatShortDate } from "@/lib/datetime";
import type { ImportEntityType } from "@prisma/client";

export type RecentImportRow = {
  id: string;
  entityType: ImportEntityType;
  originalFilename: string;
  successRows: number;
  createdAt: string;
  createdByName: string;
  canUndo: boolean;
  undone: boolean;
};

function countLabel(row: RecentImportRow): string {
  const { singular, plural } = ENTITY_LABELS[row.entityType];
  return `${row.successRows} ${row.successRows === 1 ? singular : plural}`;
}

function UndoButton({ jobId }: { jobId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [done, setDone] = useState(false);

  if (done) return <span className="shrink-0 text-xs text-[var(--color-ink-subtle)]">Undone</span>;

  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          try {
            await undoImportAction(jobId);
            setDone(true);
            router.refresh();
          } catch {
            setDone(true);
          }
        })
      }
      className="shrink-0 text-xs font-medium text-[var(--color-accent)] hover:underline disabled:opacity-60"
    >
      {pending ? "Undoing…" : "Undo"}
    </button>
  );
}

/** Step 1's right-hand "Recent imports" panel (R8Import1): count + type, filename, who/when, and Undo (within 7 days, admin or the importer) or "Kept" after that. */
export function RecentImports({ rows }: { rows: RecentImportRow[] }) {
  if (rows.length === 0) return null;

  return (
    <div className="w-[340px] shrink-0 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] p-4">
      <h3 className="mb-3 text-[13px] font-medium text-[var(--color-ink)]">Recent imports</h3>
      <div className="flex flex-col gap-4">
        {rows.map((row) => (
          <div key={row.id} className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-[13.5px] text-[var(--color-ink)]">{countLabel(row)}</p>
              <p className="truncate text-xs text-[var(--color-ink-subtle)]">
                {row.originalFilename} · {row.createdByName} · {formatShortDate(row.createdAt)}
              </p>
            </div>
            {row.undone ? <span className="shrink-0 text-xs text-[var(--color-ink-subtle)]">Undone</span> : row.canUndo ? <UndoButton jobId={row.id} /> : <span className="shrink-0 text-xs text-[var(--color-ink-subtle)]">Kept</span>}
          </div>
        ))}
      </div>
    </div>
  );
}
