"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Upload } from "lucide-react";
import { useToast } from "@/components/shell/toast-provider";
import { uploadDocumentAction } from "./actions";

/**
 * Round 4 screen 16 (R4MandateDocuments): "Drop files here or choose files"
 * -- uploads straight away with a sensible display name, no dialog.
 * Round 9 R9Documents: an empty Documents tab is this one drop zone and
 * nothing else, shown bigger and centred (an upward arrow, "Drop files
 * here", an "Upload" button) rather than the compact bar that still sits
 * above the table once there are documents to list.
 */
export function DocumentDropzone({
  linkField,
  linkId,
  empty = false,
}: {
  linkField: "organizationId" | "personId" | "opportunityId" | "mandateId" | "candidateProcessId" | "intelligenceItemId";
  linkId: string;
  empty?: boolean;
}) {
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
      fd.set(linkField, linkId);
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
        // Round 8 Part D: a page-level drop-anywhere listener (record-dropzone.tsx)
        // also handles drop events for candidate records -- this zone's own
        // handling must win when the drop lands here specifically.
        e.stopPropagation();
        setDragging(false);
        const file = e.dataTransfer.files?.[0];
        if (file) upload(file);
      }}
      className={
        empty
          ? `flex flex-col items-center justify-center gap-2 rounded-[6px] border border-dashed px-5 py-10 text-center ${dragging ? "border-[var(--color-accent)] bg-[var(--color-active)]" : "border-[var(--color-line)]"}`
          : `flex items-center gap-3 rounded-[6px] border border-dashed px-5 py-4 ${dragging ? "border-[var(--color-accent)] bg-[var(--color-active)]" : "border-[var(--color-line)]"}`
      }
    >
      {empty ? (
        <>
          <Upload className="h-5 w-5 text-[var(--color-muted)]" />
          <p className="text-sm text-[var(--color-ink)]">{pending ? "Uploading…" : "Drop files here"}</p>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={pending}
            className="mt-1 h-9 rounded-md border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-3.5 text-sm text-[var(--color-ink)] hover:bg-[var(--color-canvas)]"
          >
            Upload
          </button>
        </>
      ) : (
        <>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] bg-[var(--color-sunk)] text-[var(--color-muted)]">
            <Upload className="h-4 w-4" />
          </span>
          <div className="text-sm">
            {pending ? (
              <span className="text-[var(--color-ink-subtle)]">Uploading…</span>
            ) : (
              <>
                Drop files here or{" "}
                <button type="button" onClick={() => inputRef.current?.click()} className="font-medium text-[var(--color-accent)] hover:underline">
                  choose files
                </button>
              </>
            )}
          </div>
        </>
      )}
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
