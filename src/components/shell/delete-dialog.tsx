"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SegmentedToggle } from "@/components/ui/segmented-toggle";
import { deleteRecordAction, restoreRecordAction } from "@/lib/delete-actions";
import { useToast } from "@/components/shell/toast-provider";
import type { DeletableType, DeleteImpact } from "@/lib/delete";

const REASONS = [
  { value: "Created by mistake", label: "Created by mistake" },
  { value: "Duplicate", label: "Duplicate" },
  { value: "Test data", label: "Test data" },
  { value: "Other", label: "Other" },
] as const;

const TYPE_NOUN: Record<DeletableType, string> = { ORGANIZATION: "organisation", PERSON: "person", MANDATE: "mandate", OPPORTUNITY: "opportunity", ACTIVITY: "activity", TASK: "task" };

/** Matches the cron job's own retention window (src/app/api/cron/purge-archived/route.ts), not a workspace preference yet. */
const RESTORE_WINDOW_DAYS = 30;

/**
 * Round 9 R9Delete: a short confirmation, not the "what happens to everything
 * linked" table this used to show -- the fetch against /api/delete-impact
 * still runs (it's what finds a blocked delete, e.g. an invoiced placement),
 * it just no longer has a table of its own to fill in once it resolves.
 */
export function DeleteDialog({
  type,
  id,
  recordLabel,
  toastNoun,
  listHref,
  onClose,
}: {
  type: DeletableType;
  id: string;
  /** The record's own display name/title, already known to the caller -- shown as the subtitle right away instead of waiting on the impact fetch. */
  recordLabel?: string;
  /** Round 11 A7: for type ACTIVITY, the caller's own more specific noun ("note", "call", "email", "meeting") -- the toast says that, never "Activity deleted". */
  toastNoun?: string;
  /** Where to send the browser after deleting, since the page it was on is now gone (a record's own page). Omit for something that isn't a page of its own, like an activity on a timeline -- the dialog just closes and the caller's own view refreshes. */
  listHref?: string;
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

  async function handleDelete() {
    setPending(true);
    setError(null);
    try {
      await deleteRecordAction(type, id, reason || undefined);
      if (listHref) router.push(listHref);
      else router.refresh();
      onClose();
      const toastNounResolved = toastNoun ?? noun;
      showToast({
        kind: "undo",
        title: `${toastNounResolved.charAt(0).toUpperCase()}${toastNounResolved.slice(1)} deleted`,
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
      <DialogContent className="max-w-[460px]">
        <DialogHeader>
          <DialogTitle>Delete {recordLabel ?? `this ${noun}`}?</DialogTitle>
          <p className="mt-1.5 text-sm text-[var(--color-muted)]">You can restore it from Recently deleted for {RESTORE_WINDOW_DAYS} days.</p>
        </DialogHeader>
        <div className="flex flex-col gap-[18px] py-1">
          <div>
            <span className="mb-1.5 block text-[13px] text-[var(--color-ink2)]">Reason</span>
            <SegmentedToggle options={REASONS} value={reason} onChange={setReason} />
          </div>
          {error ? <p className="text-sm text-[var(--color-warn)]">{error}</p> : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" variant="destructive" disabled={pending} onClick={handleDelete}>
            {pending ? "Deleting…" : "Delete"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
