"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, FileText } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/shell/toast-provider";
import { analyzeAddFromCvFileAction, saveAddFromCvsAction, type AddFromCvMatch } from "./add-from-cvs-actions";

type Row = {
  file: File;
  status: "analyzing" | "ready";
  name: string;
  role: string | null;
  email: string | null;
  matches: AddFromCvMatch[];
  action: "new" | "skip" | { addToPersonId: string };
  checked: boolean;
};

/** Round 8 Part D (R8CVDrop): "Add from CVs" -- opened by dropping CVs on the People list, or "+ New → Candidates from CVs". */
export function AddFromCvsDialog({ open, onOpenChange, initialFiles, aiConfigured }: { open: boolean; onOpenChange: (open: boolean) => void; initialFiles: File[]; aiConfigured: boolean }) {
  const router = useRouter();
  const { showToast } = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [saving, setSaving] = useState(false);
  const addedFiles = useRef(new Set<string>());

  function fileKey(f: File) {
    return `${f.name}_${f.size}_${f.lastModified}`;
  }

  async function addFiles(files: File[]) {
    const fresh = files.filter((f) => !addedFiles.current.has(fileKey(f)));
    if (fresh.length === 0) return;
    fresh.forEach((f) => addedFiles.current.add(fileKey(f)));

    setRows((prev) => [...prev, ...fresh.map((file): Row => ({ file, status: "analyzing", name: "", role: null, email: null, matches: [], action: "new", checked: true }))]);

    for (const file of fresh) {
      const fd = new FormData();
      fd.set("file", file);
      try {
        const result = await analyzeAddFromCvFileAction(fd);
        setRows((prev) =>
          prev.map((r) =>
            r.file === file
              ? {
                  ...r,
                  status: "ready",
                  name: result.name,
                  role: result.role,
                  email: result.email,
                  matches: result.matches,
                  action: result.matches[0] ? { addToPersonId: result.matches[0].id } : "new",
                  checked: Boolean(result.name.trim()),
                }
              : r,
          ),
        );
      } catch {
        setRows((prev) => prev.map((r) => (r.file === file ? { ...r, status: "ready", checked: false } : r)));
      }
    }
  }

  // Seed from files dropped on the People list before the dialog opened.
  const seeded = useRef(false);
  useEffect(() => {
    if (open && !seeded.current && initialFiles.length > 0) {
      seeded.current = true;
      void addFiles(initialFiles);
    }
    if (!open) seeded.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialFiles]);

  function reset() {
    setRows([]);
    addedFiles.current = new Set();
  }

  const processableCount = rows.filter((r) => r.checked && r.action !== "skip" && r.name.trim()).length;

  async function handleSave() {
    setSaving(true);
    try {
      const fd = new FormData();
      const meta = rows.map((r) => ({ action: r.checked ? r.action : ("skip" as const), name: r.name }));
      rows.forEach((r, i) => fd.set(`file_${i}`, r.file));
      fd.set("meta", JSON.stringify(meta));
      const result = await saveAddFromCvsAction(fd);
      showToast({ kind: "success", title: `${result.created} candidate${result.created === 1 ? "" : "s"} added`, body: "View the People list to see them." });
      onOpenChange(false);
      reset();
      router.refresh();
    } catch (e) {
      showToast({ kind: "error", title: "Could not save", body: e instanceof Error ? e.message : "Try again." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        onOpenChange(v);
        if (!v) reset();
      }}
    >
      <DialogContent className="max-w-[780px]">
        <DialogHeader>
          <DialogTitle>Add from CVs</DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-2">
          {rows.length === 0 ? (
            <p className="py-6 text-center text-sm text-[var(--color-ink-subtle)]">Add CV files to get started.</p>
          ) : (
            rows.map((r, i) => (
              <div key={i} className="flex items-center gap-3 rounded-[6px] border border-[var(--color-line)] px-3 py-2.5">
                <Checkbox checked={r.checked} disabled={!r.name.trim()} onCheckedChange={(v) => setRows((prev) => prev.map((row, idx) => (idx === i ? { ...row, checked: Boolean(v) } : row)))} />
                <FileText className="h-4 w-4 shrink-0 text-[var(--color-muted)]" />
                <div className="min-w-0 flex-1">
                  {r.status === "analyzing" ? (
                    <p className="m-0 text-[13.5px] text-[var(--color-ink-subtle)]">Reading {r.file.name}…</p>
                  ) : r.name.trim() ? (
                    <>
                      <p className="m-0 truncate text-[13.5px] text-[var(--color-ink)]">{r.name}</p>
                      <p className="m-0 truncate text-[12px] text-[var(--color-ink-subtle)]">{r.file.name}</p>
                    </>
                  ) : (
                    <>
                      <p className="m-0 text-[13.5px] font-medium text-[var(--color-status-danger-ink)]">Name not found</p>
                      <p className="m-0 truncate text-[12px] text-[var(--color-ink-subtle)]">{r.file.name}</p>
                    </>
                  )}
                </div>

                {aiConfigured && r.status === "ready" && (r.role || r.email) ? (
                  <div className="w-[220px] shrink-0 text-[13px] text-[var(--color-ink-subtle)]">
                    {r.role ? <p className="m-0 truncate">{r.role}</p> : null}
                    {r.email ? <p className="m-0 truncate">{r.email}</p> : null}
                  </div>
                ) : null}

                {r.status === "ready" && !r.name.trim() ? (
                  <Input
                    placeholder="Full name"
                    className="h-9 w-[180px]"
                    onChange={(e) => {
                      const value = e.target.value;
                      setRows((prev) => prev.map((row, idx) => (idx === i ? { ...row, name: value, checked: Boolean(value.trim()) } : row)));
                    }}
                  />
                ) : r.status === "ready" ? (
                  <select
                    className="h-9 w-[190px] shrink-0 rounded-md border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-2.5 text-[13px] text-[var(--color-ink)]"
                    value={typeof r.action === "string" ? r.action : `add:${r.action.addToPersonId}`}
                    onChange={(e) => {
                      const value = e.target.value;
                      const action: Row["action"] = value === "new" || value === "skip" ? value : { addToPersonId: value.replace("add:", "") };
                      setRows((prev) => prev.map((row, idx) => (idx === i ? { ...row, action } : row)));
                    }}
                  >
                    <option value="new">New candidate</option>
                    {r.matches.map((m) => (
                      <option key={m.id} value={`add:${m.id}`}>
                        Add to {m.name}
                      </option>
                    ))}
                    <option value="skip">Skip</option>
                  </select>
                ) : null}
              </div>
            ))
          )}
        </div>

        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="flex items-center gap-1.5 self-start text-[13px] font-medium text-[var(--color-accent)]"
        >
          <Plus className="h-3.5 w-3.5" /> Add more CVs
        </button>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".pdf,.doc,.docx"
          className="hidden"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            if (files.length) void addFiles(files);
            e.target.value = "";
          }}
        />

        <DialogFooter>
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" disabled={saving || processableCount === 0} onClick={handleSave}>
            {saving ? "Saving…" : `Save ${processableCount}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
