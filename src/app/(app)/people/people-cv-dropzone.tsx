"use client";

import { useEffect, useState } from "react";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import { AddFromCvsDialog } from "./add-from-cvs-dialog";

/**
 * Round 8 Part D (R8CVDrop): "Add from CVs" opens by dropping CV files
 * anywhere on the People list, or from "+ New → Candidates from CVs" (a
 * link to /people?addFromCvs=1, read here to open the dialog empty so the
 * person can pick files with "+ Add more CVs").
 */
export function PeopleCvDropzone({ aiConfigured, children }: { aiConfigured: boolean; children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [open, setOpen] = useState(false);
  const [initialFiles, setInitialFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (searchParams.get("addFromCvs") === "1") {
      queueMicrotask(() => {
        setInitialFiles([]);
        setOpen(true);
      });
      router.replace(pathname);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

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
        const files = Array.from(e.dataTransfer.files ?? []);
        if (files.length === 0) return;
        setInitialFiles(files);
        setOpen(true);
      }}
      className={dragging ? "rounded-[8px] outline-dashed outline-2 outline-offset-4 outline-[var(--color-accent)]" : undefined}
    >
      {children}
      <AddFromCvsDialog open={open} onOpenChange={setOpen} initialFiles={initialFiles} aiConfigured={aiConfigured} />
    </div>
  );
}
