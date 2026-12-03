"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { UploadCloud, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { initials } from "@/lib/utils";
import { useToast } from "@/components/shell/toast-provider";
import { createDraftsFromFilesAction, processDraftAction, setDraftPersonAction, saveDraftWithoutAiAction, type BatchRow } from "./batch-actions";
import { AddCallNotesDialog } from "./add-call-notes-dialog";
import type { PersonOption } from "./with-picker";

function extOf(filename: string) {
  const m = /\.([^.]+)$/.exec(filename);
  return m ? m[1]!.toUpperCase() : "FILE";
}

function splitName(name: string): [string, string] {
  const [first, ...rest] = name.split(" ");
  return [first ?? "?", rest.join(" ") || ""];
}

export function CallNotesBatchClient({ initialRows, allPeople, aiConfigured }: { initialRows: BatchRow[]; allPeople: PersonOption[]; aiConfigured: boolean }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { showToast } = useToast();
  const [rows, setRows] = useState(initialRows);
  const [uploading, setUploading] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const processingIds = useRef<Set<string>>(new Set());

  const openNewDialog = searchParams.get("new") === "1";

  // Fire the AI read for every row still "Reading…" -- client-orchestrated (no polling): each row flips to "Review" as its own promise resolves.
  useEffect(() => {
    if (!aiConfigured) return;
    for (const row of rows) {
      if (row.status === "READING" && !processingIds.current.has(row.id)) {
        processingIds.current.add(row.id);
        processDraftAction(row.id)
          .then((updated) => setRows((prev) => prev.map((r) => (r.id === updated.id ? updated : r))))
          .catch(() => setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, status: "READY" } : r))))
          .finally(() => processingIds.current.delete(row.id));
      }
    }
  }, [rows, aiConfigured]);

  async function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      const fd = new FormData();
      for (const f of Array.from(files)) fd.append("files", f);
      const result = await createDraftsFromFilesAction(fd);
      setRows((prev) => [...result.rows, ...prev]);
    } catch {
      // Round 8 fixes #1: never surface a raw server error in the toast.
      showToast({ kind: "error", title: "Couldn't add those files. Try again.", actionLabel: "Retry", onAction: () => handleFiles(files) });
    } finally {
      setUploading(false);
    }
  }

  async function handlePick(rowId: string, personId: string) {
    const updated = await setDraftPersonAction(rowId, personId);
    setRows((prev) => prev.map((r) => (r.id === rowId ? updated : r)));
  }

  async function handleSaveWithoutAi(rowId: string) {
    setSavingId(rowId);
    try {
      const updated = await saveDraftWithoutAiAction(rowId);
      setRows((prev) => prev.map((r) => (r.id === rowId ? updated : r)));
    } catch {
      showToast({ kind: "error", title: "Couldn't save the call. Try again.", actionLabel: "Retry", onAction: () => handleSaveWithoutAi(rowId) });
    } finally {
      setSavingId(null);
    }
  }

  const savedCount = rows.filter((r) => r.status === "SAVED").length;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="m-0 text-[28px] font-light leading-tight tracking-[-0.01em]">Call notes</h1>
          {rows.length > 0 ? (
            <p className="mt-1 text-[14px] text-[var(--color-ink2)]">
              {rows.length} call{rows.length === 1 ? "" : "s"} · {savedCount} saved
            </p>
          ) : null}
        </div>
        <Button variant="secondary" onClick={() => fileInputRef.current?.click()} disabled={uploading}>
          <UploadCloud className="h-3.5 w-3.5" /> {uploading ? "Adding…" : rows.length === 0 ? "Add files" : "Add more"}
        </Button>
        <input ref={fileInputRef} type="file" multiple accept=".docx,.txt,.vtt,.srt,.pdf" className="hidden" onChange={(e) => handleFiles(e.target.files)} />
      </div>

      {rows.length === 0 ? (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            handleFiles(e.dataTransfer.files);
          }}
          className="flex flex-col items-center justify-center gap-2 rounded-[6px] border border-dashed border-[var(--color-line)] px-6 py-14 text-center text-sm text-[var(--color-ink-subtle)]"
        >
          <UploadCloud className="h-6 w-6" />
          <p className="m-0">Drop transcripts here</p>
          <Button type="button" size="sm" variant="secondary" onClick={() => fileInputRef.current?.click()} disabled={uploading}>
            {uploading ? "Adding…" : "Choose files"}
          </Button>
        </div>
      ) : (
        <div className="rounded-[6px] border border-[var(--color-line)] bg-[var(--color-card)]">
          {rows.map((row, i) => (
            <div key={row.id} className={`flex items-center gap-4 px-5 py-4 ${i > 0 ? "border-t border-[var(--color-line)]" : ""}`}>
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[4px] border border-[var(--color-line)] text-[9px] font-semibold text-[var(--color-ink-subtle)]">{extOf(row.filename)}</span>
                <div className="min-w-0">
                  <p className="m-0 truncate text-sm font-medium">{row.filename}</p>
                  <p className="m-0 text-xs text-[var(--color-ink-subtle)]">Today</p>
                </div>
              </div>

              <div className="w-[220px] shrink-0">
                {row.matchedPersonId && row.matchedPersonName ? (
                  <div className="flex items-center gap-2">
                    <Avatar className="h-6 w-6">
                      <AvatarFallback className="text-[10px]">{initials(...splitName(row.matchedPersonName))}</AvatarFallback>
                    </Avatar>
                    <span className="truncate text-sm">
                      {row.matchedPersonName}
                      {row.matchedOrgName ? ` · ${row.matchedOrgName}` : ""}
                    </span>
                  </div>
                ) : row.status === "READING" ? (
                  <span className="text-sm text-[var(--color-ink-subtle)]">Reading…</span>
                ) : (
                  <Select onValueChange={(v) => handlePick(row.id, v)}>
                    <SelectTrigger className="h-9">
                      <SelectValue placeholder="Who was the call with?" />
                    </SelectTrigger>
                    <SelectContent>
                      {allPeople.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.firstName} {p.lastName}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>

              {aiConfigured ? (
                <div className="w-[160px] shrink-0 text-sm text-[var(--color-ink-subtle)]">
                  {row.status !== "READING" && (row.updatesCount > 0 || row.tasksCount > 0)
                    ? [row.updatesCount ? `${row.updatesCount} update${row.updatesCount === 1 ? "" : "s"}` : null, row.tasksCount ? `${row.tasksCount} task${row.tasksCount === 1 ? "" : "s"}` : null].filter(Boolean).join(" · ")
                    : null}
                </div>
              ) : null}

              <div className="w-[110px] shrink-0 text-right">
                {row.status === "SAVED" ? (
                  <span className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--color-status-success-ink)]">
                    <CheckCircle2 className="h-4 w-4" /> Saved
                  </span>
                ) : row.status === "READING" ? (
                  <span className="text-sm text-[var(--color-ink-subtle)]">Reading…</span>
                ) : aiConfigured ? (
                  <Button asChild>
                    <Link href={`/call-notes/${row.id}`}>Review</Link>
                  </Button>
                ) : (
                  <Button disabled={!row.matchedPersonId || savingId === row.id} onClick={() => handleSaveWithoutAi(row.id)}>
                    {savingId === row.id ? "Saving…" : "Save"}
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {openNewDialog ? (
        <AddCallNotesDialog
          recordContext={{}}
          withPeopleDefault={[]}
          allPeople={allPeople}
          aiConfigured={aiConfigured}
          trigger={<span />}
          autoOpen
          onAutoOpenClose={() => router.replace("/call-notes")}
        />
      ) : null}
    </div>
  );
}
