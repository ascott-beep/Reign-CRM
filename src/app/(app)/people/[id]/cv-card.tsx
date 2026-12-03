"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Upload, Sparkles } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/shell/toast-provider";
import { formatShortDate } from "@/lib/datetime";
import { CvThumbnail } from "./cv-thumbnail";
import { CvFullscreenPreviewDialog, type PreviewDoc } from "./cv-preview-dialog";
import { DetailsFromCvDialog } from "./details-from-cv-dialog";
import { uploadCvAnywhereAction, getCvDetailsDiffAction, type CvDetailRow } from "./cv-actions";

export type CurrentCv = { id: string; filename: string; mimeType: string; uploadedAt: string };

/** Round 8 Part D (R8CVCard): the first card in a candidate's right column -- No CV / Uploading / Uploaded (+ "N details found · Review" when AI is on). */
export function CvCard({ personId, personName, firstName, cv, aiConfigured }: { personId: string; personName: string; firstName: string; cv: CurrentCv | null; aiConfigured: boolean }) {
  const router = useRouter();
  const { showToast } = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState<{ filename: string; progress: number } | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [details, setDetails] = useState<CvDetailRow[] | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!aiConfigured || !cv) {
      queueMicrotask(() => {
        if (!cancelled) setDetails(null);
      });
      return;
    }
    // Passive background check -- failures (e.g. the CV isn't a PDF, or the
    // AI call fails/times out) just mean the "N details found" line doesn't
    // appear, no toast: this isn't a user-initiated action, so there's
    // nothing to retry here. A click on "Review" would be a user action,
    // but the line only ever renders once this has already succeeded.
    getCvDetailsDiffAction(personId)
      .then((result) => {
        if (!cancelled) setDetails(result?.rows ?? null);
      })
      .catch(() => {
        if (!cancelled) setDetails(null);
      });
    return () => {
      cancelled = true;
    };
  }, [personId, cv, aiConfigured]);

  async function upload(file: File) {
    setUploading({ filename: file.name, progress: 0 });
    const timer = setInterval(() => {
      setUploading((u) => (u && u.progress < 90 ? { ...u, progress: u.progress + Math.random() * 20 } : u));
    }, 200);
    try {
      await uploadCvAnywhereAction(personId, file);
      setUploading((u) => (u ? { ...u, progress: 100 } : u));
      showToast({ kind: "success", title: "CV uploaded", body: file.name });
      router.refresh();
    } catch {
      // Round 8 fixes #1: never surface a raw server error (e.g. a storage
      // failure) in the toast -- always one plain sentence, with Retry.
      showToast({ kind: "error", title: "Couldn't upload the CV. Try again.", actionLabel: "Retry", onAction: () => upload(file) });
    } finally {
      clearInterval(timer);
      setUploading(null);
    }
  }

  const previewDoc: PreviewDoc | null = cv ? { id: cv.id, filename: cv.filename, mimeType: cv.mimeType } : null;

  return (
    <Card>
      <CardContent className="p-4 pb-4">
        <h3 className="m-0 mb-2.5 text-sm font-medium">CV</h3>

        {uploading ? (
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] bg-[var(--color-sunk)] text-[10px] font-semibold text-[var(--color-muted)]">PDF</span>
            <div className="min-w-0 flex-1">
              <p className="m-0 truncate text-[13.5px] text-[var(--color-ink)]">{uploading.filename}</p>
              <p className="m-0 mt-0.5 text-[12px] text-[var(--color-ink-subtle)]">Uploading · {Math.min(99, Math.round(uploading.progress))}%</p>
              <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-[var(--color-sunk)]">
                <div className="h-full rounded-full bg-[var(--color-ink)] transition-all" style={{ width: `${Math.min(99, uploading.progress)}%` }} />
              </div>
            </div>
          </div>
        ) : !cv ? (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setDragging(false);
              const file = e.dataTransfer.files?.[0];
              if (file) upload(file);
            }}
            className={`flex flex-col items-center gap-2 rounded-[6px] border border-dashed px-4 py-6 text-center ${dragging ? "border-[var(--color-accent)] bg-[var(--color-active)]" : "border-[var(--color-line)] bg-[var(--color-sunk)]"}`}
          >
            <Upload className="h-4 w-4 text-[var(--color-muted)]" />
            <p className="m-0 text-[13.5px] text-[var(--color-ink)]">Drop CV here</p>
            <Button type="button" size="sm" variant="secondary" onClick={() => inputRef.current?.click()}>
              Upload
            </Button>
          </div>
        ) : (
          <>
            <button type="button" onClick={() => setPreviewOpen(true)} className="block w-full cursor-pointer border-0 bg-transparent p-0 text-left">
              <CvThumbnail name={personName} />
            </button>
            <div className="mt-2.5 flex items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] bg-[var(--color-sunk)] text-[10px] font-semibold text-[var(--color-muted)]">
                {cv.mimeType === "application/pdf" ? "PDF" : "DOC"}
              </span>
              <div className="min-w-0 flex-1">
                <p className="m-0 truncate text-[13.5px] text-[var(--color-ink)]">{cv.filename}</p>
                <p className="m-0 text-[12px] text-[var(--color-ink-subtle)]">{formatShortDate(cv.uploadedAt)}</p>
              </div>
              <Button type="button" size="sm" variant="secondary" onClick={() => setPreviewOpen(true)}>
                Preview
              </Button>
            </div>
            {aiConfigured && details && details.length > 0 ? (
              <button
                type="button"
                onClick={() => setDetailsOpen(true)}
                className="mt-2.5 flex w-full items-center justify-between rounded-[6px] bg-[var(--color-active)] px-3 py-2 text-left"
              >
                <span className="flex items-center gap-1.5 text-[13px] text-[var(--color-ink)]">
                  <Sparkles className="h-3.5 w-3.5 text-[var(--color-accent)]" /> {details.length} detail{details.length === 1 ? "" : "s"} found
                </span>
                <span className="rounded-md bg-[var(--color-ink)] px-2.5 py-1 text-[12.5px] font-medium text-[var(--color-surface)]">Review</span>
              </button>
            ) : null}
          </>
        )}

        <input
          ref={inputRef}
          type="file"
          className="hidden"
          accept=".pdf,.doc,.docx"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) upload(file);
            e.target.value = "";
          }}
        />
      </CardContent>

      <CvFullscreenPreviewDialog doc={previewDoc} open={previewOpen} onOpenChange={setPreviewOpen} />
      {aiConfigured && details ? <DetailsFromCvDialog open={detailsOpen} onOpenChange={setDetailsOpen} personId={personId} firstName={firstName} rows={details} /> : null}
    </Card>
  );
}
