"use client";

import { useState } from "react";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormErrorBanner } from "@/components/ui/form-error-banner";
import { useToast } from "@/components/shell/toast-provider";
import { updateStageProbabilityAction } from "../actions";

/**
 * Round 6 U7 — win % used to be an inline number box in the main list, saved
 * all six at once with a page-level "Save probabilities" button. Neither is
 * in the design; this keeps the win % concept but moves editing it into the
 * stage's own small pop-up, saved on its own. Stage renaming still isn't
 * available (needs a schema change — see the page's own note), so this is
 * the only thing the pop-up edits for now.
 */
export function EditProbabilityDialog({ stage, stageLabel, probability }: { stage: string; stageLabel: string; probability: number }) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { showToast } = useToast();

  async function handleSubmit(formData: FormData) {
    setPending(true);
    setError(null);
    try {
      await updateStageProbabilityAction(stage, formData);
      setOpen(false);
      showToast({ kind: "success", title: "Saved" });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong saving this. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Edit ${stageLabel}`}
        className="text-[var(--color-muted)] hover:text-[var(--color-ink)]"
      >
        <Pencil className="h-3.5 w-3.5" />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{stageLabel}</DialogTitle>
          </DialogHeader>
          <form action={handleSubmit} className="flex flex-col gap-4">
            <FormErrorBanner message={error ?? undefined} />
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="probability">Win %</Label>
              <Input id="probability" name="probability" type="number" min={0} max={100} defaultValue={probability} required />
              <p className="text-xs text-[var(--color-ink-subtle)]">How often an opportunity at this stage goes on to win, used to weight the pipeline total on Overview.</p>
            </div>
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? "Saving…" : "Save"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
