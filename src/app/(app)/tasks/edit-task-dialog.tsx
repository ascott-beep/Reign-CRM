"use client";

import { useActionState, useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DateMenu } from "@/components/ui/date-menu";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { label } from "@/lib/labels";
import { updateTaskAction, type EditTaskFormState } from "./actions";
import type { TaskWithLinks } from "./page";

const TYPES = ["CALL", "EMAIL", "LINKEDIN", "RESEARCH", "FOLLOW_UP", "MEETING", "INTERVIEW", "ADMIN", "OTHER"];

/**
 * Round 11 Pack B item 2's row ⋯ menu "Edit" -- title/type/due date/assignee,
 * same grid as the New task pop-up (task-form.tsx). Round 11 Pack C (C5):
 * dropped the Priority field to match that pop-up's design, which doesn't
 * show one -- its value is carried through unseen via a hidden input so an
 * existing task's priority is never silently reset to Normal on save.
 */
export function EditTaskDialog({ task, users, onClose }: { task: TaskWithLinks; users: { id: string; firstName: string; lastName: string }[]; onClose: () => void }) {
  const boundAction = updateTaskAction.bind(null, task.id);
  const [state, formAction] = useActionState<EditTaskFormState, FormData>(boundAction, {});
  const errors = state.errors ?? {};
  // Round 11 Pack B item 2: "open" is derived straight from the action's own
  // result (success closes it) plus a plain dismissed flag (Cancel/the X),
  // rather than an effect calling setState off a ref-counted "did this
  // already submit" guess -- that version broke under Strict Mode's double
  // effect invocation in dev, closing the dialog the instant it opened.
  const [dismissed, setDismissed] = useState(false);
  const open = !dismissed && !state.success;

  useEffect(() => {
    if (!open) onClose();
  }, [open, onClose]);

  return (
    <Dialog open={open} onOpenChange={(v) => !v && setDismissed(true)}>
      <DialogContent className="max-w-[560px]">
        <DialogHeader>
          <DialogTitle>Edit task</DialogTitle>
        </DialogHeader>
        <form action={formAction} className="flex flex-col gap-4">
          <input type="hidden" name="priority" value={task.priority} />

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="edit-type">Type</Label>
              <Select name="type" defaultValue={task.type}>
                <SelectTrigger id="edit-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {label(t)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="edit-dueDate">Due date</Label>
              <DateMenu id="edit-dueDate" name="dueDate" required defaultValue={new Date(task.dueDate).toISOString().slice(0, 10)} />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="edit-title">Title</Label>
            <Input id="edit-title" name="title" defaultValue={task.title} required />
            {errors.title ? <p className="text-xs text-[var(--color-status-danger-ink)]">{errors.title[0]}</p> : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="edit-assignedUserId">Assigned to</Label>
            <Select name="assignedUserId" defaultValue={task.assignedUserId}>
              <SelectTrigger id="edit-assignedUserId">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {users.map((u) => (
                  <SelectItem key={u.id} value={u.id}>
                    {u.firstName} {u.lastName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => setDismissed(true)}>
              Cancel
            </Button>
            <SubmitButton />
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending}>
      {pending ? "Saving…" : "Save"}
    </Button>
  );
}
