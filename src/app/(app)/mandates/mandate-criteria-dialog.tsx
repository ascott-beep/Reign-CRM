"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { label } from "@/lib/labels";
import { updateMandateCriteriaAction } from "./mandate-criteria-actions";

export type EditableCriterion = { id?: string; title: string; description: string; priority: "ESSENTIAL" | "IMPORTANT" | "USEFUL" };

function emptyRow(): EditableCriterion {
  return { title: "", description: "", priority: "IMPORTANT" };
}

/** Round 11 Pack C (C12): the Overview tab's own Assessment criteria Edit -- title, priority, description, reorder (up/down), delete and add, all at once. */
export function MandateCriteriaDialog({ mandateId, criteria, trigger }: { mandateId: string; criteria: EditableCriterion[]; trigger: React.ReactNode }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<EditableCriterion[]>(criteria.length > 0 ? criteria : [emptyRow()]);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function openDialog() {
    setRows(criteria.length > 0 ? criteria : [emptyRow()]);
    setError(null);
    setOpen(true);
  }

  function updateRow(i: number, patch: Partial<EditableCriterion>) {
    setRows((prev) => prev.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  }
  function move(i: number, dir: -1 | 1) {
    setRows((prev) => {
      const next = [...prev];
      const j = i + dir;
      if (j < 0 || j >= next.length) return prev;
      [next[i], next[j]] = [next[j]!, next[i]!];
      return next;
    });
  }

  function handleSave() {
    const cleaned = rows.map((r) => ({ ...r, title: r.title.trim() })).filter((r) => r.title.length > 0);
    startTransition(async () => {
      try {
        await updateMandateCriteriaAction(mandateId, cleaned);
        setOpen(false);
        router.refresh();
      } catch {
        setError("Failed to save the assessment criteria.");
      }
    });
  }

  return (
    <>
      <span onClick={openDialog}>{trigger}</span>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-[640px]">
          <DialogHeader>
            <DialogTitle>Assessment criteria</DialogTitle>
          </DialogHeader>

          <div className="flex max-h-[60vh] flex-col gap-4 overflow-y-auto py-1">
            {rows.map((row, i) => (
              <div key={i} className="flex flex-col gap-2 rounded-[6px] border border-[var(--color-line)] p-3">
                <div className="flex items-start gap-2">
                  <Input value={row.title} onChange={(e) => updateRow(i, { title: e.target.value })} placeholder="Title" className="flex-1" />
                  <Select value={row.priority} onValueChange={(v) => updateRow(i, { priority: v as EditableCriterion["priority"] })}>
                    <SelectTrigger className="w-40 shrink-0">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(["ESSENTIAL", "IMPORTANT", "USEFUL"] as const).map((p) => (
                        <SelectItem key={p} value={p}>
                          {label(p)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <div className="flex shrink-0 gap-1">
                    <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up" className="flex h-9 w-9 items-center justify-center rounded-md text-[var(--color-muted)] disabled:opacity-30">
                      <ArrowUp className="h-4 w-4" />
                    </button>
                    <button type="button" onClick={() => move(i, 1)} disabled={i === rows.length - 1} aria-label="Move down" className="flex h-9 w-9 items-center justify-center rounded-md text-[var(--color-muted)] disabled:opacity-30">
                      <ArrowDown className="h-4 w-4" />
                    </button>
                    <button type="button" onClick={() => setRows((prev) => prev.filter((_, idx) => idx !== i))} aria-label="Remove criterion" className="flex h-9 w-9 items-center justify-center rounded-md text-[var(--color-muted)] hover:text-[var(--color-ink)]">
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label className="text-xs text-[var(--color-muted)]">Description</Label>
                  <Textarea value={row.description} onChange={(e) => updateRow(i, { description: e.target.value })} rows={2} placeholder="What good looks like, in the client's own terms" />
                </div>
              </div>
            ))}
            <button type="button" onClick={() => setRows((prev) => [...prev, emptyRow()])} className="flex w-fit items-center gap-1.5 text-[13px] text-[var(--color-ink2)]">
              <Plus className="h-3.5 w-3.5" /> Add a criterion
            </button>
            {error ? <p className="text-sm text-[var(--color-warn)]">{error}</p> : null}
          </div>

          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="button" onClick={handleSave} disabled={pending}>
              {pending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
