"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { TaskRowActions } from "@/app/(app)/tasks/task-row-actions";
import { TaskForm, type LinkContext } from "@/app/(app)/tasks/task-form";
import { label } from "@/lib/labels";
import { formatShortDate } from "@/lib/datetime";

export type NextUpTask = { id: string; title: string; type: string; dueDate: Date; status: string; assigneeName: string };

/**
 * Round 11 Pack C (C3/C12): back to the record's single next task (the
 * primaryNextTask every stage change and activity keeps up to date), not a
 * list of every open task -- matching R11OppRecord.png's "Next up": a small
 * grey label, the task's own title in full (never truncated), then its
 * type, due date and owner in grey, with Complete on the right.
 *
 * C5: "Add task" opens the New task pop-up in place (task-form.tsx) instead
 * of navigating to /tasks/new -- this component owns that dialog's open
 * state since it's the one place the trigger lives.
 */
export function NextUpCard({
  task,
  users,
  currentUserId,
  linkContext,
  linkLabel,
  titleContactName,
  titleOrgName,
}: {
  task: NextUpTask | null;
  users: { id: string; firstName: string; lastName: string }[];
  currentUserId: string;
  linkContext: LinkContext;
  linkLabel: string;
  titleContactName?: string;
  titleOrgName?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  return (
    <Card>
      <CardContent className="flex flex-col gap-1 pt-4">
        {task ? (
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <p className="m-0 text-xs text-[var(--color-ink-subtle)]">Next up</p>
              <p className="m-0 mt-0.5 text-[15px] font-medium text-[var(--color-ink)]">{task.title}</p>
              <p className="m-0 mt-0.5 text-[13px] text-[var(--color-ink-subtle)]">
                {label(task.type)} · {formatShortDate(task.dueDate)} · {task.assigneeName}
              </p>
            </div>
            <TaskRowActions taskId={task.id} status={task.status} />
          </div>
        ) : (
          <div className="flex items-center justify-between">
            <p className="m-0 text-sm text-[var(--color-ink-subtle)]">No next action scheduled.</p>
            <button type="button" onClick={() => setOpen(true)} className="text-sm font-medium text-[var(--color-highlight)] hover:underline">
              Add task
            </button>
          </div>
        )}
      </CardContent>
      <TaskForm
        open={open}
        onClose={() => setOpen(false)}
        onDone={() => {
          setOpen(false);
          router.refresh();
        }}
        users={users}
        currentUserId={currentUserId}
        linkContext={linkContext}
        linkLabel={linkLabel}
        titleContactName={titleContactName}
        titleOrgName={titleOrgName}
      />
    </Card>
  );
}
