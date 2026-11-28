"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { MoreHorizontal, ShieldCheck, PencilLine, Trash2 } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { verifyIntelligenceAction, deleteIntelligenceAction } from "../actions";
import { EditSignalDialog } from "./edit-signal-dialog";
import type { IntelligenceConfidence, IntelligenceType, CommercialRelevance } from "@prisma/client";

type Item = {
  id: string;
  title: string;
  type: IntelligenceType;
  details: string | null;
  sourceUrl: string | null;
  confidence: IntelligenceConfidence;
  commercialRelevance: CommercialRelevance;
};

/** Round 6 Part H (I4, R6 screen 06) -- Mark verified moves from a prominent header button into here, alongside Edit and Delete, matching the screenshot's ⋯ menu exactly. */
export function SignalMoreMenu({ item }: { item: Item }) {
  const router = useRouter();
  const [editOpen, setEditOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function markVerified() {
    startTransition(async () => {
      await verifyIntelligenceAction(item.id);
      router.refresh();
    });
  }

  function remove() {
    if (!window.confirm("Delete this signal? This can't be undone.")) return;
    startTransition(() => deleteIntelligenceAction(item.id));
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            disabled={pending}
            aria-label="More"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[var(--color-line)] bg-[var(--color-card)] text-[var(--color-ink2)] hover:bg-[var(--color-active)]"
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {item.confidence !== "VERIFIED" ? (
            <DropdownMenuItem onSelect={markVerified}>
              <ShieldCheck className="h-4 w-4" /> Mark verified
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem onSelect={() => setEditOpen(true)}>
            <PencilLine className="h-4 w-4" /> Edit
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={remove} className="text-[var(--color-status-danger-ink)]">
            <Trash2 className="h-4 w-4" /> Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <EditSignalDialog item={item} open={editOpen} onClose={() => setEditOpen(false)} />
    </>
  );
}
