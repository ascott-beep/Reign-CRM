"use client";

import { useState } from "react";
import Link from "next/link";
import { MoreHorizontal, Pencil, Sparkles, Download, UserX, ShieldCheck, Trash2 } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { DeleteDialog } from "@/components/shell/delete-dialog";
import { useAskAtlas } from "@/components/shell/ask-atlas/ask-atlas-provider";
import { DownloadDataDialog } from "../download-data-dialog";
import { AnonymiseDialog } from "../anonymise-button";
import { CandidateProfileDialog, type SerializedCandidateProfile } from "../candidate-profile-dialog";

const ASK_PROMPTS = ["Summarise", "What's the latest", "Who could fit this role"];

/**
 * R6 screen 03 "⋯ (Edit, Ask AI, Download data, Anonymise, Delete)" — and,
 * for a candidate, "Record consent" (P9: consent is no longer a prominent
 * card, it's reached from here and from the Audit tab).
 */
export function PersonOverflowMenu({
  personId,
  personName,
  firstName,
  canEdit,
  canRecordConsent,
  canManage,
  isCandidate,
  isPlacedCandidate,
  mandateTitle,
  candidateProfile,
}: {
  personId: string;
  personName: string;
  firstName: string;
  /** canMutate(user.role) — Edit and Record consent. */
  canEdit: boolean;
  canRecordConsent: boolean;
  /** Admin-only actions: Download data, Anonymise, Delete. */
  canManage: boolean;
  isCandidate: boolean;
  isPlacedCandidate: boolean;
  mandateTitle: string | null;
  candidateProfile: SerializedCandidateProfile | null;
}) {
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [anonymiseOpen, setAnonymiseOpen] = useState(false);
  const [consentOpen, setConsentOpen] = useState(false);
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
          {canEdit ? (
            <DropdownMenuItem asChild>
              <Link href={`/people/${personId}/edit`}>
                <Pencil className="h-3.5 w-3.5" /> Edit
              </Link>
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem
            onSelect={() => openAskAtlas({ recordContext: `The user is viewing the person "${personName}" in Atlas.`, suggestedPrompts: ASK_PROMPTS })}
          >
            <Sparkles className="h-3.5 w-3.5" /> Ask AI
          </DropdownMenuItem>
          {isCandidate && canRecordConsent ? (
            <DropdownMenuItem onSelect={() => setConsentOpen(true)}>
              <ShieldCheck className="h-3.5 w-3.5" /> Record consent
            </DropdownMenuItem>
          ) : null}
          {canManage ? (
            <DropdownMenuItem onSelect={() => setDownloadOpen(true)}>
              <Download className="h-3.5 w-3.5" /> Download data
            </DropdownMenuItem>
          ) : null}
          {canManage && isCandidate && isPlacedCandidate ? (
            <DropdownMenuItem onSelect={() => setAnonymiseOpen(true)}>
              <UserX className="h-3.5 w-3.5" /> Anonymise
            </DropdownMenuItem>
          ) : null}
          {canManage ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => setDeleteOpen(true)} className="text-[var(--color-warn)]">
                <Trash2 className="h-3.5 w-3.5" /> Delete
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      {deleteOpen ? <DeleteDialog type="PERSON" id={personId} recordLabel={personName} listHref="/people" onClose={() => setDeleteOpen(false)} /> : null}
      {canManage ? <DownloadDataDialog open={downloadOpen} onClose={() => setDownloadOpen(false)} personId={personId} personName={personName} /> : null}
      {canManage && isCandidate ? (
        <AnonymiseDialog personId={personId} firstName={firstName} mandateTitle={mandateTitle} open={anonymiseOpen} onClose={() => setAnonymiseOpen(false)} />
      ) : null}
      {isCandidate && canRecordConsent ? (
        <CandidateProfileDialog personId={personId} profile={candidateProfile} open={consentOpen} onClose={() => setConsentOpen(false)} />
      ) : null}
    </>
  );
}
