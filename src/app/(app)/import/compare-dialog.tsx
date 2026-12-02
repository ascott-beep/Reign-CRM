"use client";

import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getExistingRecordAction } from "./actions";
import type { ImportEntityTypeKey } from "@/lib/import/types";

/** Round 8 Part C Step 3 "Compare" -- the existing record next to the incoming row, field by field. */
export function CompareDialog({
  open,
  onOpenChange,
  entityType,
  existingId,
  existingLabel,
  incoming,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entityType: ImportEntityTypeKey;
  existingId: string;
  existingLabel: string;
  incoming: Record<string, string>;
}) {
  const [existing, setExisting] = useState<Record<string, string> | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    getExistingRecordAction(entityType, existingId).then((result) => {
      if (!cancelled) setExisting(result);
    });
    return () => {
      cancelled = true;
    };
  }, [open, entityType, existingId]);

  const keys = Array.from(new Set([...(existing ? Object.keys(existing) : []), ...Object.keys(incoming)]));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Compare with {existingLabel}</DialogTitle>
        </DialogHeader>
        {!existing ? (
          <p className="text-sm text-[var(--color-ink-subtle)]">Loading…</p>
        ) : (
          <div className="overflow-hidden rounded-md border border-[var(--color-border)]">
            <div className="grid grid-cols-[1fr_1fr_1fr] gap-3 border-b border-[var(--color-border)] bg-[var(--color-canvas)] px-4 py-2 text-xs font-medium text-[var(--color-ink-subtle)]">
              <span>Field</span>
              <span>In Atlas</span>
              <span>Incoming</span>
            </div>
            {keys.map((key) => {
              const existingValue = existing[key] || "";
              const incomingValue = incoming[key] || "";
              const differs = existingValue !== incomingValue && incomingValue !== "";
              return (
                <div key={key} className="grid grid-cols-[1fr_1fr_1fr] gap-3 border-b border-[var(--color-border)] px-4 py-2 text-[13px] last:border-b-0">
                  <span className="text-[var(--color-ink-subtle)]">{key}</span>
                  <span className="text-[var(--color-ink)]">{existingValue || "·"}</span>
                  <span className={differs ? "font-medium text-[var(--color-accent)]" : "text-[var(--color-ink)]"}>{incomingValue || "·"}</span>
                </div>
              );
            })}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
