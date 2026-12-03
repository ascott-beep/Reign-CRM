"use client";

import { FileText } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

export type PreviewDoc = { id: string; filename: string; mimeType: string };

/**
 * Round 8 Part D: the inline/full-screen CV preview. A PDF gets the
 * browser's own native viewer in an iframe pointed at the inline-serving
 * /api/documents/:id/view route -- no pdf.js, per the brief. A Word
 * document has no live rendered preview here (docx-preview etc. is
 * explicitly out of scope for this round); rather than claim a preview
 * that doesn't exist, this shows the file and an honest "download to view"
 * fallback instead.
 *
 * Round 8 Part E generalises this to text/plain too (a saved call's
 * transcript, always stored that way -- see call-notes/apply.ts) since a
 * browser renders plain text inline the same way it renders a PDF.
 */
export function CvPreviewBody({ doc }: { doc: PreviewDoc }) {
  if (doc.mimeType === "application/pdf" || doc.mimeType === "text/plain") {
    return <iframe title={doc.filename} src={`/api/documents/${doc.id}/view`} className="h-full min-h-[70vh] w-full rounded-[6px] border border-[var(--color-line)] bg-white" />;
  }
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 rounded-[6px] border border-dashed border-[var(--color-line)] bg-[var(--color-sunk)] p-10 text-center">
      <FileText className="h-8 w-8 text-[var(--color-muted)]" />
      <p className="m-0 text-sm font-medium">{doc.filename}</p>
      <p className="m-0 text-[13px] text-[var(--color-ink-subtle)]">Preview not available, download to view.</p>
      <Button variant="secondary" asChild>
        <a href={`/api/documents/${doc.id}/download`}>Download</a>
      </Button>
    </div>
  );
}

export function CvFullscreenPreviewDialog({ doc, open, onOpenChange }: { doc: PreviewDoc | null; open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[90vh] max-w-[90vw] flex-col gap-3">
        <DialogHeader>
          <DialogTitle>{doc?.filename ?? "Preview"}</DialogTitle>
        </DialogHeader>
        <div className="min-h-0 flex-1">{doc ? <CvPreviewBody doc={doc} /> : null}</div>
      </DialogContent>
    </Dialog>
  );
}
