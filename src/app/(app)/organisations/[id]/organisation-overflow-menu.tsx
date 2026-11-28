"use client";

import { useState } from "react";
import Link from "next/link";
import { MoreHorizontal, Pencil, Sparkles, Trash2 } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { DeleteDialog } from "@/components/shell/delete-dialog";
import { useResearchPanel } from "@/components/shell/research-panel/research-panel-provider";
import { useAskAtlas } from "@/components/shell/ask-atlas/ask-atlas-provider";

const ASK_PROMPTS = ["Summarise", "What's the latest", "Who could fit this role"];

/** R6 screen 01/02 "⋯ (Edit, Research, Ask AI, Delete)" — replaces the row of separate header buttons the brief's O8 flags. */
export function OrganisationOverflowMenu({ organizationId, organizationName }: { organizationId: string; organizationName: string }) {
  const [deleteOpen, setDeleteOpen] = useState(false);
  const { openForOrganization } = useResearchPanel();
  const { open: openAskAtlas } = useAskAtlas();

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label="More actions"
            title="More actions"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[4px] border border-[var(--color-line)] bg-[var(--color-card)] text-[var(--color-ink)]"
          >
            <MoreHorizontal className="h-[18px] w-[18px]" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem asChild>
            <Link href={`/organisations/${organizationId}/edit`}>
              <Pencil className="h-3.5 w-3.5" /> Edit
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => openForOrganization(organizationId, organizationName)}>
            <Sparkles className="h-3.5 w-3.5" /> Research
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => openAskAtlas({ recordContext: `The user is viewing the company "${organizationName}" in Atlas.`, suggestedPrompts: ASK_PROMPTS })}
          >
            <Sparkles className="h-3.5 w-3.5" /> Ask AI
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setDeleteOpen(true)} className="text-[var(--color-warn)]">
            <Trash2 className="h-3.5 w-3.5" /> Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {deleteOpen ? <DeleteDialog type="ORGANIZATION" id={organizationId} recordLabel={organizationName} listHref="/organisations" onClose={() => setDeleteOpen(false)} /> : null}
    </>
  );
}
