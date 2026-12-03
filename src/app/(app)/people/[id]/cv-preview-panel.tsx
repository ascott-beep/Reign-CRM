"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Download, Eye, Upload as UploadIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/components/shell/toast-provider";
import { formatShortDate } from "@/lib/datetime";
import { CvPreviewBody, CvFullscreenPreviewDialog } from "./cv-preview-dialog";
import { uploadCvAnywhereAction } from "./cv-actions";

export type CvVersion = { id: string; filename: string; mimeType: string; uploadedAt: string; versionNumber: number; isCurrentVersion: boolean };

/** Round 8 Part D (R8CandidateCV): the CV tab's left panel -- version picker, download, full screen, replace, and the inline preview below. */
export function CvPreviewPanel({ personId, versions }: { personId: string; versions: CvVersion[] }) {
  const router = useRouter();
  const { showToast } = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const current = versions.find((v) => v.isCurrentVersion) ?? versions[0] ?? null;
  const [selectedId, setSelectedId] = useState<string | null>(current?.id ?? null);
  const [fullscreen, setFullscreen] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const versionCountRef = useRef(versions.length);

  useEffect(() => {
    if (versions.length > versionCountRef.current) {
      const newest = [...versions].sort((a, b) => b.versionNumber - a.versionNumber)[0];
      if (newest) queueMicrotask(() => setSelectedId(newest.id));
    }
    versionCountRef.current = versions.length;
  }, [versions]);

  const selected = versions.find((v) => v.id === selectedId) ?? current;

  async function handleReplace(file: File) {
    setReplacing(true);
    try {
      await uploadCvAnywhereAction(personId, file);
      showToast({ kind: "success", title: "CV replaced", body: file.name });
      router.refresh();
    } catch {
      showToast({ kind: "error", title: "Couldn't upload the CV. Try again.", actionLabel: "Retry", onAction: () => handleReplace(file) });
    } finally {
      setReplacing(false);
    }
  }

  async function handleFirstUpload(file: File) {
    setUploading(true);
    try {
      await uploadCvAnywhereAction(personId, file);
      showToast({ kind: "success", title: "CV uploaded", body: file.name });
      router.refresh();
    } catch {
      showToast({ kind: "error", title: "Couldn't upload the CV. Try again.", actionLabel: "Retry", onAction: () => handleFirstUpload(file) });
    } finally {
      setUploading(false);
    }
  }

  if (!selected) {
    // Round 8 fixes #3 (R8CandidateCVEmpty): one big drop zone filling the
    // full width of this column, not a narrow static "No CV uploaded yet."
    // box with no drop target of its own.
    return (
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const file = e.dataTransfer.files?.[0];
          if (file) handleFirstUpload(file);
        }}
        className={`flex min-h-[560px] flex-1 flex-col items-center justify-center gap-3 rounded-[6px] border border-dashed ${dragging ? "border-[var(--color-accent)] bg-[var(--color-active)]" : "border-[var(--color-line)] bg-[var(--color-sunk)]"}`}
      >
        <UploadIcon className="h-5 w-5 text-[var(--color-muted)]" />
        <p className="m-0 text-[13.5px] text-[var(--color-ink)]">Drop CV here</p>
        <Button type="button" size="sm" variant="secondary" disabled={uploading} onClick={() => inputRef.current?.click()}>
          {uploading ? "Uploading…" : "Upload"}
        </Button>
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,.doc,.docx"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleFirstUpload(file);
            e.target.value = "";
          }}
        />
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3 rounded-[6px] border border-[var(--color-line)] bg-[var(--color-card)] p-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] bg-[var(--color-sunk)] text-[10px] font-semibold text-[var(--color-muted)]">
          {selected.mimeType === "application/pdf" ? "PDF" : "DOC"}
        </span>
        <div className="min-w-0 flex-1">
          <p className="m-0 truncate text-[13.5px] font-medium text-[var(--color-ink)]">{selected.filename}</p>
          <p className="m-0 text-[12px] text-[var(--color-ink-subtle)]">Uploaded {formatShortDate(selected.uploadedAt)}</p>
        </div>

        <Select value={selected.id} onValueChange={setSelectedId}>
          <SelectTrigger className="h-9 w-[180px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {[...versions]
              .sort((a, b) => b.versionNumber - a.versionNumber)
              .map((v) => (
                <SelectItem key={v.id} value={v.id}>
                  Version {v.versionNumber} · {formatShortDate(v.uploadedAt)}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>

        <Button type="button" size="icon" variant="secondary" aria-label="Download" asChild>
          <a href={`/api/documents/${selected.id}/download`}>
            <Download className="h-4 w-4" />
          </a>
        </Button>
        <Button type="button" size="icon" variant="secondary" aria-label="Full screen" onClick={() => setFullscreen(true)}>
          <Eye className="h-4 w-4" />
        </Button>
        <Button type="button" variant="secondary" disabled={replacing} onClick={() => inputRef.current?.click()}>
          <UploadIcon className="h-[14px] w-[14px]" /> {replacing ? "Replacing…" : "Replace"}
        </Button>
        <input
          ref={inputRef}
          type="file"
          className="hidden"
          accept=".pdf,.doc,.docx"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleReplace(file);
            e.target.value = "";
          }}
        />
      </div>

      <div className="min-h-[60vh] flex-1 rounded-[6px]">
        <CvPreviewBody doc={{ id: selected.id, filename: selected.filename, mimeType: selected.mimeType }} />
      </div>

      <CvFullscreenPreviewDialog doc={{ id: selected.id, filename: selected.filename, mimeType: selected.mimeType }} open={fullscreen} onOpenChange={setFullscreen} />
    </div>
  );
}
