"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DateMenu } from "@/components/ui/date-menu";
import { TimeField } from "@/components/ui/time-field";
import { DeleteDialog } from "@/components/shell/delete-dialog";
import { updateActivityAction } from "@/app/(app)/activities/composer-actions";
import { label } from "@/lib/labels";

const TYPE_NOUN: Record<string, string> = { NOTE: "note", EMAIL: "email", CALL: "call", MEETING: "meeting" };

function dateOnly(d: Date) {
  return d.toISOString().slice(0, 10);
}
function timeOnly(d: Date) {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/**
 * Round 10 item 5: the same ⋯ menu the records use (Edit, Delete), on every
 * note/email/call/meeting in a timeline. Delete opens the same R9Delete
 * pop-up as a record, and the item goes to Recently deleted for 30 days.
 */
export function TimelineItemMenu({
  activityId,
  activityType,
  subject,
  summary,
  date,
  hasStructuredSummary,
  canEdit,
  canDelete,
}: {
  activityId: string;
  activityType: string;
  subject: string | null;
  summary: string | null;
  date: Date;
  /** A CALL with an AI-parsed summary (sections/next steps) -- editing stays to subject and when it happened, so free text can't corrupt that structure. */
  hasStructuredSummary: boolean;
  canEdit: boolean;
  canDelete: boolean;
}) {
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  if (!canEdit && !canDelete) return null;
  const noun = TYPE_NOUN[activityType] ?? "activity";

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label="More actions"
            title="More actions"
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[4px] text-[var(--color-ink-subtle)] hover:bg-[var(--color-active)] hover:text-[var(--color-ink)]"
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {canEdit ? (
            <DropdownMenuItem onSelect={() => setEditOpen(true)}>
              <Pencil className="h-3.5 w-3.5" /> Edit
            </DropdownMenuItem>
          ) : null}
          {canDelete ? (
            <DropdownMenuItem onSelect={() => setDeleteOpen(true)} className="text-[var(--color-warn)]">
              <Trash2 className="h-3.5 w-3.5" /> Delete
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      {editOpen ? (
        <EditActivityDialog
          activityId={activityId}
          activityType={activityType}
          subject={subject}
          summary={summary}
          date={date}
          hasStructuredSummary={hasStructuredSummary}
          onClose={() => setEditOpen(false)}
        />
      ) : null}
      {deleteOpen ? (
        <DeleteDialog type="ACTIVITY" id={activityId} recordLabel={`this ${noun}`} toastNoun={noun} onClose={() => setDeleteOpen(false)} />
      ) : null}
    </>
  );
}

function EditActivityDialog({
  activityId,
  activityType,
  subject,
  summary,
  date,
  hasStructuredSummary,
  onClose,
}: {
  activityId: string;
  activityType: string;
  subject: string | null;
  summary: string | null;
  date: Date;
  hasStructuredSummary: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [subjectValue, setSubjectValue] = useState(subject ?? "");
  const [notesValue, setNotesValue] = useState(summary ?? "");
  const [when, setWhen] = useState(() => dateOnly(date));
  const [whenTime, setWhenTime] = useState(() => timeOnly(date));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const showSubject = activityType !== "NOTE";
  const showNotes = !hasStructuredSummary;

  async function handleSave() {
    setPending(true);
    setError(null);
    try {
      await updateActivityAction(activityId, {
        ...(showSubject ? { subject: subjectValue.trim() || null } : {}),
        occurredAt: `${when}T${whenTime}`,
        ...(showNotes ? { summary: notesValue.trim() || null } : {}),
      });
      router.refresh();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save changes.");
      setPending(false);
    }
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-[460px]">
        <DialogHeader>
          <DialogTitle>Edit {label(activityType).toLowerCase()}</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-3 py-1">
          {showSubject ? <Input placeholder="Subject" value={subjectValue} onChange={(e) => setSubjectValue(e.target.value)} /> : null}
          <div className="flex items-center gap-2">
            <DateMenu value={when} onChange={setWhen} className="h-9 flex-1 text-sm" />
            <TimeField value={whenTime} onChange={setWhenTime} className="h-9 w-24 text-sm" aria-label="Time" />
          </div>
          {showNotes ? <Textarea placeholder="Notes" rows={4} value={notesValue} onChange={(e) => setNotesValue(e.target.value)} /> : null}
          {error ? <p className="text-sm text-[var(--color-warn)]">{error}</p> : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" disabled={pending} onClick={handleSave}>
            {pending ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
