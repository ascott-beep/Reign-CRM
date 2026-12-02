"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/shell/toast-provider";
import { uploadCvAnywhereAction } from "./cv-actions";

/**
 * Round 8 Part D: "Dropping a file anywhere on a candidate record adds it.
 * A CV becomes the new current version and never deletes the old one." A
 * drop that lands on a more specific drop zone inside the page (the CV
 * card's own zone, the CV tab's "Documents" drop zone) is handled by that
 * zone first and stops here via stopPropagation, so this page-wide
 * listener only ever fires for a drop elsewhere on the record.
 */
export function RecordDropzone({ personId, children }: { personId: string; children: React.ReactNode }) {
  const router = useRouter();
  const { showToast } = useToast();
  const [dragging, setDragging] = useState(false);

  async function upload(file: File) {
    try {
      await uploadCvAnywhereAction(personId, file);
      showToast({ kind: "success", title: "CV uploaded", body: file.name });
      router.refresh();
    } catch {
      showToast({ kind: "error", title: "Couldn't upload the CV. Try again.", actionLabel: "Retry", onAction: () => upload(file) });
    }
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        const file = e.dataTransfer.files?.[0];
        if (file) upload(file);
      }}
      className={dragging ? "rounded-[8px] outline-dashed outline-2 outline-offset-4 outline-[var(--color-accent)]" : undefined}
    >
      {children}
    </div>
  );
}
