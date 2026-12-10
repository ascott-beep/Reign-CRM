"use client";

import { useState } from "react";
import { MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { DeleteDialog } from "@/components/shell/delete-dialog";
import { EditTaskDialog } from "./edit-task-dialog";
import type { TaskWithLinks } from "./page";

/** Round 11 Pack B item 2 (B2 #9) -- shown on row hover, right of the date; the Tasks page's own row-level Edit/Delete, same delete dialog every other record uses. */
export function TaskMoreMenu({ task, users }: { task: TaskWithLinks; users: { id: string; firstName: string; lastName: string }[] }) {
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label="More"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[4px] text-[var(--color-ink2)] opacity-0 hover:bg-[var(--color-active)] focus-visible:opacity-100 group-hover:opacity-100"
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setEditOpen(true)}>
            <Pencil className="h-3.5 w-3.5" /> Edit
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setDeleteOpen(true)} className="text-[var(--color-status-danger-ink)]">
            <Trash2 className="h-3.5 w-3.5" /> Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {editOpen ? <EditTaskDialog task={task} users={users} onClose={() => setEditOpen(false)} /> : null}
      {deleteOpen ? <DeleteDialog type="TASK" id={task.id} recordLabel={task.title} onClose={() => setDeleteOpen(false)} /> : null}
    </>
  );
}
