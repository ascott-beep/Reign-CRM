"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Sparkles } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/shell/toast-provider";
import { applyCvDetailsAction, type CvDetailRow } from "./cv-actions";

/** Round 8 Part D (R8CVFill): "Details from CV" -- Now vs From CV, tick to apply. */
export function DetailsFromCvDialog({
  open,
  onOpenChange,
  personId,
  firstName,
  rows,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  personId: string;
  firstName: string;
  rows: CvDetailRow[];
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [checked, setChecked] = useState<Record<string, boolean>>(() => Object.fromEntries(rows.filter((r) => !r.same).map((r) => [r.key, true])));
  const [edited, setEdited] = useState<Record<string, string>>({});
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const tickable = useMemo(() => rows.filter((r) => !r.same), [rows]);
  const selectedCount = tickable.filter((r) => checked[r.key]).length;

  async function handleUpdate() {
    setPending(true);
    try {
      const selection = tickable.filter((r) => checked[r.key]).map((r) => ({ key: r.key, value: edited[r.key] ?? r.fromCv }));
      await applyCvDetailsAction(personId, selection);
      showToast({ kind: "success", title: "Details updated from CV", body: `${selection.length} field${selection.length === 1 ? "" : "s"} updated.` });
      onOpenChange(false);
      router.refresh();
    } catch (e) {
      showToast({ kind: "error", title: "Could not update", body: e instanceof Error ? e.message : "Try again." });
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[760px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[var(--color-accent)]" /> Details from CV
          </DialogTitle>
        </DialogHeader>

        <div className="rounded-[6px] border border-[var(--color-line)]">
          <div className="grid grid-cols-[28px_1fr_1fr_1fr] gap-3 border-b border-[var(--color-line)] px-3 py-2 text-xs text-[var(--color-ink-subtle)]">
            <span />
            <span>Field</span>
            <span>Now</span>
            <span>From CV</span>
          </div>
          {rows.map((r) => {
            const isSame = r.same;
            return (
              <div key={r.key} className="grid grid-cols-[28px_1fr_1fr_1fr] items-center gap-3 border-b border-[var(--color-line)] px-3 py-2.5 text-[13.5px] last:border-b-0">
                <span>{isSame ? null : <Checkbox checked={Boolean(checked[r.key])} onCheckedChange={(v) => setChecked((c) => ({ ...c, [r.key]: Boolean(v) }))} />}</span>
                <span className="text-[var(--color-ink)]">{r.label}</span>
                <span className={r.now === "Empty" ? "text-[var(--color-ink-subtle)]" : "text-[var(--color-ink)]"}>{r.now}</span>
                {isSame ? (
                  <span className="text-[var(--color-ink-subtle)]">Same</span>
                ) : editingKey === r.key ? (
                  <Input
                    autoFocus
                    defaultValue={edited[r.key] ?? r.fromCv}
                    onBlur={(e) => {
                      setEdited((v) => ({ ...v, [r.key]: e.target.value }));
                      setEditingKey(null);
                    }}
                    className="h-8 text-[13px]"
                  />
                ) : (
                  <button type="button" onClick={() => setEditingKey(r.key)} className="truncate text-left text-[var(--color-ink)] underline decoration-dotted underline-offset-2">
                    {edited[r.key] ?? r.fromCv}
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <DialogFooter className="items-center justify-between sm:justify-between">
          <span className="text-[13px] text-[var(--color-ink-subtle)]">
            {selectedCount} of {tickable.length} selected
          </span>
          <div className="flex gap-2">
            <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="button" disabled={pending || selectedCount === 0} onClick={handleUpdate}>
              {pending ? "Updating…" : `Update ${firstName}`}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
