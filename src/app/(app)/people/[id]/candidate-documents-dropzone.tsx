"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/shell/toast-provider";
import { uploadDocumentAction } from "../../documents/actions";

/**
 * Round 8 fixes #3 (R8CandidateCVEmpty): the Documents card's own drop zone
 * -- vertical icon/text/button, matching the CV card and the CV panel's
 * own empty state, not the shared DocumentDropzone's horizontal "Drop files
 * here or choose files" row (that one stays as-is for Organisations/
 * Opportunities/Mandates, which weren't asked to change) or its helper text.
 */
export function CandidateDocumentsDropzone({ personId }: { personId: string }) {
  const router = useRouter();
  const { showToast } = useToast();
  const [dragging, setDragging] = useState(false);
  const [pending, setPending] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  async function upload(file: File) {
    setPending(true);
    try {
      const fd = new FormData();
      fd.set("file", file);
      fd.set("displayName", file.name.replace(/\.[^/.]+$/, ""));
      fd.set("category", "OTHER");
      fd.set("personId", personId);
      await uploadDocumentAction(fd);
      showToast({ kind: "success", title: "Document uploaded", body: file.name });
      router.refresh();
    } catch {
      showToast({ kind: "error", title: "Couldn't upload the file. Try again.", actionLabel: "Retry", onAction: () => upload(file) });
    } finally {
      setPending(false);
    }
  }

  return (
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
      <p className="m-0 text-[13.5px] text-[var(--color-ink)]">Drop files here</p>
      <Button type="button" size="sm" variant="secondary" disabled={pending} onClick={() => inputRef.current?.click()}>
        {pending ? "Uploading…" : "Upload"}
      </Button>
      <input
        ref={inputRef}
        type="file"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) upload(file);
          e.target.value = "";
        }}
      />
    </div>
  );
}
