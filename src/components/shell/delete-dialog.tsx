"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SegmentedToggle } from "@/components/ui/segmented-toggle";
import { deleteRecordAction, restoreRecordAction } from "@/lib/delete-actions";
import { useToast } from "@/components/shell/toast-provider";
import type { DeletableType, DeleteImpact, LinkedRow } from "@/lib/delete";

const REASONS = [
  { value: "Created by mistake", label: "Created by mistake" },
  { value: "Duplicate", label: "Duplicate" },
  { value: "Test data", label: "Test data" },
  { value: "Other", label: "Other" },
] as const;

const TYPE_NOUN: Record<DeletableType, string> = { ORGANIZATION: "organisation", PERSON: "person", MANDATE: "mandate", OPPORTUNITY: "opportunity" };

/**
 * Round 6 D2 (and L4): the counts in "what happens to everything linked to
 * it" are the only part that genuinely needs the /api/delete-impact round
 * trip -- the category and what-happens-to-it text are fixed per type. So
 * the table renders with these stub rows the instant the dialog opens
 * (count omitted, not "Loading…"), and swaps in the real fetched rows
 * (current.linked, same order, now with their counts) once the background
 * fetch resolves -- same "open instantly, fill in counts progressively"
 * pattern as the Convert to mandate dialog's Q6 fix.
 */
const STATIC_LINKED_ROWS: Record<DeletableType, LinkedRow[]> = {
  ORGANIZATION: [
    { label: "Mandates", detail: "Kept, still linked to this client." },
    { label: "Opportunities", detail: "Kept, still linked to this client." },
    { label: "People", detail: "Stay in the CRM; the link to this organisation stays too." },
    { label: "Documents", detail: "Kept with the organisation, so they return if you restore it." },
    { label: "Activity history", detail: 'Kept, with an "Organisation deleted" entry added.' },
  ],
  PERSON: [
    { label: "Searches", detail: "Removed from each search. The mandates stay." },
    { label: "Open tasks", detail: "Deleted with the person." },
    { label: "Documents", detail: "Kept with the person, so they return if you restore them." },
    { label: "Activity history", detail: 'Kept, with a "Person deleted" entry added.' },
  ],
  MANDATE: [
    { label: "Candidates", detail: "Taken off this search. The people stay in the CRM." },
    { label: "Interviews", detail: "Cancelled and removed with the mandate." },
    { label: "Open tasks", detail: "Deleted with the mandate." },
    { label: "Documents", detail: "Kept with the mandate, so they return if you restore it." },
    { label: "Activity history", detail: 'Kept, with a "Mandate deleted" entry added.' },
  ],
  OPPORTUNITY: [
    { label: "Open tasks", detail: "Deleted with the opportunity." },
    { label: "Documents", detail: "Kept with the opportunity, so they return if you restore it." },
    { label: "Activity history", detail: 'Kept, with an "Opportunity deleted" entry added.' },
  ],
};

/**
 * d11/d12 — shows the delete confirmation immediately with its real table of
 * what happens; what's linked to this specific record (the counts) loads in
 * the background, and the subtitle comes straight from the caller (every
 * caller already has it on screen) rather than waiting on a fetch for it too.
 */
export function DeleteDialog({
  type,
  id,
  recordLabel,
  listHref,
  onClose,
}: {
  type: DeletableType;
  id: string;
  /** The record's own display name/title, already known to the caller -- shown as the subtitle right away instead of waiting on the impact fetch. */
  recordLabel?: string;
  listHref: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [impact, setImpact] = useState<DeleteImpact | null>(null);
  const [reason, setReason] = useState<(typeof REASONS)[number]["value"] | "">("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/delete-impact?type=${type}&id=${id}`)
      .then((r) => r.json())
      .then((d: DeleteImpact) => {
        setImpact(d);
        setLoadedFor(id);
      })
      .catch(() => setError("Could not load what's linked to this record."));
  }, [type, id]);

  const current = loadedFor === id ? impact : null;
  const noun = TYPE_NOUN[type];
  const linkedRows = current?.linked ?? STATIC_LINKED_ROWS[type];

  async function handleDelete() {
    setPending(true);
    setError(null);
    try {
      await deleteRecordAction(type, id, reason || undefined);
      router.push(listHref);
      onClose();
      showToast({
        kind: "undo",
        title: `${noun.charAt(0).toUpperCase()}${noun.slice(1)} deleted`,
        actionLabel: "Undo",
        onAction: () => {
          restoreRecordAction(type, id);
          router.refresh();
        },
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to delete this record.");
      setPending(false);
    }
  }

  // Blocked status needs the fetch (it depends on this specific record's own
  // data, e.g. an invoiced placement) -- the dialog opens on the normal
  // confirmation below and swaps to this once that resolves, rather than
  // waiting to show anything at all.
  if (current?.blocked) {
    return (
      <Dialog open onOpenChange={(v) => !v && onClose()}>
        <DialogContent className="max-w-[600px]">
          <DialogHeader>
            <DialogTitle>This {noun} can&apos;t be deleted</DialogTitle>
            <p className="mt-1.5 text-sm text-[var(--color-muted)]">{recordLabel ?? current.subtitle}</p>
          </DialogHeader>
          <div className="flex flex-col gap-4 py-1">
            <div className="flex items-start gap-2.5 rounded-[4px] bg-[var(--color-status-warning-bg)] p-3.5 text-sm text-[var(--color-ink)]">
              <span>{current.blocked.message}</span>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="button" variant="secondary" asChild>
              <a href={current.blocked.alternativeHref}>{current.blocked.alternativeLabel}</a>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-[600px]">
        <DialogHeader>
          <DialogTitle>Delete this {noun}?</DialogTitle>
          {recordLabel || current ? <p className="mt-1.5 text-sm text-[var(--color-muted)]">{recordLabel ?? current?.subtitle}</p> : null}
        </DialogHeader>
        <div className="flex flex-col gap-[18px] py-1">
          <div className="overflow-hidden rounded-[4px] border border-[var(--color-line)]">
            <div className="border-b border-[var(--color-line)] bg-[var(--color-sunk)] px-3.5 py-2.5 text-[13px] text-[var(--color-muted)]">
              What happens to everything linked to it
            </div>
            {linkedRows.map((row, i) => (
              <div key={row.label} className={`grid grid-cols-[150px_minmax(0,1fr)] gap-3 px-3.5 py-2.5 text-sm ${i > 0 ? "border-t border-[var(--color-line)]" : ""}`}>
                <span>{row.label}</span>
                <span className="text-[13.5px] text-[var(--color-ink2)]">{row.detail}</span>
              </div>
            ))}
          </div>
          <div>
            <span className="mb-1.5 block text-[13px] text-[var(--color-ink2)]">Why are you deleting it?</span>
            <SegmentedToggle options={REASONS} value={reason} onChange={setReason} />
            <p className="mt-1.5 text-xs text-[var(--color-muted)]">Optional. Shown in Recently deleted and the audit log.</p>
          </div>
          {error ? <p className="text-sm text-[var(--color-warn)]">{error}</p> : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" variant="destructive" disabled={pending} onClick={handleDelete}>
            {pending ? "Deleting…" : `Delete ${noun}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
