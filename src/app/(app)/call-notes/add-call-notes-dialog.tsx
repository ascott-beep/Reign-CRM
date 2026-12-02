"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Phone, UploadCloud, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DateMenu } from "@/components/ui/date-menu";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useToast } from "@/components/shell/toast-provider";
import { WithPicker, type PersonOption } from "./with-picker";
import { extractTranscriptTextAction, readCallNotesAction, saveCallWithoutAiAction, undoCallSaveAction, type RecordContextInput } from "./actions";

function pad2(n: number) {
  return String(n).padStart(2, "0");
}
function nowDateStr() {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
function nowTimeStr() {
  const d = new Date();
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function AddCallNotesDialog({
  recordContext,
  withPeopleDefault,
  allPeople,
  aiConfigured,
  trigger,
  autoOpen,
  onAutoOpenClose,
}: {
  recordContext: RecordContextInput;
  withPeopleDefault: PersonOption[];
  allPeople: PersonOption[];
  aiConfigured: boolean;
  /** Defaults to the standard "Add call notes" header button; pass a different trigger for the Timeline tab's quick-log slot. */
  trigger?: React.ReactNode;
  /** "+ New -> Call notes" (R8NewMenu) opens this with nothing to click -- it starts open instead of waiting for a trigger click. */
  autoOpen?: boolean;
  onAutoOpenClose?: () => void;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [open, setOpen] = useState(Boolean(autoOpen));
  const [withIds, setWithIds] = useState<string[]>(withPeopleDefault.map((p) => p.id));
  const [dateStr, setDateStr] = useState(nowDateStr());
  const [timeStr, setTimeStr] = useState(nowTimeStr());
  const [text, setText] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const allPeopleWithDefaults = mergeWithDefaults(allPeople, withPeopleDefault);
  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;

  function reset() {
    setWithIds(withPeopleDefault.map((p) => p.id));
    setDateStr(nowDateStr());
    setTimeStr(nowTimeStr());
    setText("");
    setFileError(null);
  }

  async function handleFile(file: File) {
    setFileError(null);
    const fd = new FormData();
    fd.set("file", file);
    const result = await extractTranscriptTextAction(fd);
    if ("error" in result) {
      setFileError(result.error);
      return;
    }
    setText((prev) => (prev.trim() ? `${prev}\n\n${result.text}` : result.text));
  }

  function occurredAtIso(): string {
    return new Date(`${dateStr}T${timeStr || "00:00"}`).toISOString();
  }

  async function handleReadCall() {
    setReading(true);
    try {
      const { draftId } = await readCallNotesAction({ withPersonIds: withIds, occurredAt: occurredAtIso(), transcriptText: text, recordContext });
      setOpen(false);
      reset();
      router.push(`/call-notes/${draftId}`);
    } catch {
      // Round 8 fixes #1: never surface a raw server error in the toast.
      showToast({ kind: "error", title: "Couldn't read the call. Try again.", actionLabel: "Retry", onAction: handleReadCall });
    } finally {
      setReading(false);
    }
  }

  async function handleSave() {
    setSaving(true);
    try {
      const result = await saveCallWithoutAiAction({ withPersonIds: withIds, occurredAt: occurredAtIso(), transcriptText: text, recordContext });
      setOpen(false);
      reset();
      showToast({ kind: "undo", title: "Call saved", actionLabel: "Undo", onAction: () => undoCallSaveAction(result.undo) });
      router.refresh();
    } catch {
      showToast({ kind: "error", title: "Couldn't save the call. Try again.", actionLabel: "Retry", onAction: handleSave });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (!v) {
          reset();
          onAutoOpenClose?.();
        }
      }}
    >
      <DialogTrigger asChild>
        {trigger ?? (
          <Button variant="secondary">
            <Phone className="h-3.5 w-3.5" /> Add call notes
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-w-[680px]">
          <DialogHeader>
            <DialogTitle>Add call notes</DialogTitle>
          </DialogHeader>

          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_200px]">
              <div>
                <Label>With</Label>
                <WithPicker people={allPeopleWithDefaults} value={withIds} onChange={setWithIds} />
              </div>
              <div>
                <Label>Date</Label>
                <div className="flex gap-1.5">
                  <DateMenu value={dateStr} onChange={setDateStr} className="h-10" />
                  <input
                    type="time"
                    value={timeStr}
                    onChange={(e) => setTimeStr(e.target.value)}
                    aria-label="Time"
                    className="h-10 w-[84px] rounded-md border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-2 text-sm text-[var(--color-ink)]"
                  />
                </div>
              </div>
            </div>

            <div>
              <Label>Transcript or notes</Label>
              <Textarea rows={10} value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste the transcript or write your notes here…" />
              <p className="mt-1 text-right text-xs text-[var(--color-ink-subtle)]">{wordCount.toLocaleString()} words</p>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                const file = e.dataTransfer.files?.[0];
                if (file) handleFile(file);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`flex cursor-pointer items-center justify-center gap-2 rounded-[6px] border border-dashed px-4 py-3 text-[13px] text-[var(--color-ink-subtle)] ${dragOver ? "border-[var(--color-accent)] bg-[var(--color-active)]" : "border-[var(--color-line)]"}`}
            >
              <UploadCloud className="h-4 w-4" />
              Drop Word, text, Teams, Zoom or Otter files
              <input
                ref={fileInputRef}
                type="file"
                accept=".docx,.txt,.vtt,.srt,.pdf"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFile(file);
                  e.target.value = "";
                }}
              />
            </div>
            {fileError ? <p className="text-sm text-[var(--color-warn)]">{fileError}</p> : null}
          </div>

          <div className="mt-2 flex items-center justify-between border-t border-[var(--color-line)] pt-4">
            {aiConfigured ? (
              <button type="button" onClick={handleSave} disabled={saving} className="text-[13.5px] text-[var(--color-ink2)] underline-offset-2 hover:underline">
                Save as a note only
              </button>
            ) : (
              <span />
            )}
            {aiConfigured ? (
              <Button onClick={handleReadCall} disabled={reading || saving || !text.trim()}>
                <Plus className="h-3.5 w-3.5" /> {reading ? "Reading…" : "Read call"}
              </Button>
            ) : (
              <Button onClick={handleSave} disabled={saving}>
                {saving ? "Saving…" : "Save"}
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>
  );
}

/** Keeps the pre-selected "With" people in the pickable list even if `allPeople` (e.g. a scoped list) doesn't happen to include them. */
function mergeWithDefaults(allPeople: PersonOption[], defaults: PersonOption[]): PersonOption[] {
  const ids = new Set(allPeople.map((p) => p.id));
  const extra = defaults.filter((p) => !ids.has(p.id));
  return extra.length > 0 ? [...extra, ...allPeople] : allPeople;
}
