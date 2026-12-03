"use client";

import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/**
 * Round 8 Part D's `CvFullscreenPreviewDialog` (src/app/(app)/people/[id]/cv-preview-dialog.tsx)
 * generalised to plain text: a transcript is always stored as text/plain
 * (see apply.ts), so the same "serve it, let the browser render it" idea
 * applies here too -- just with the raw string in hand already rather than
 * going through the documents API (the Review page's transcript isn't saved
 * yet when "View" is clicked, so there's no Document id to fetch from).
 */
export function TranscriptViewDialog({ open, onOpenChange, title, text }: { open: boolean; onOpenChange: (open: boolean) => void; title: string; text: string }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[90vh] max-w-[90vw] flex-col gap-3">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto whitespace-pre-wrap rounded-[6px] border border-[var(--color-line)] bg-[var(--color-sunk)] p-5 text-sm leading-relaxed text-[var(--color-ink)]">
          {text}
        </div>
      </DialogContent>
    </Dialog>
  );
}
