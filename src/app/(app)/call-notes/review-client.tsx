"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/shell/toast-provider";
import { saveCallDraftAction, undoCallSaveAction } from "./actions";
import { TranscriptViewDialog } from "./transcript-view-dialog";

type Row = { id: string; group: "update" | "brief" | "task" | "stage"; label: string; oldValue: string | null; newValue: string; checkedByDefault: boolean };

const GROUP_HEADINGS: Record<Row["group"], (recordLabel: string) => string> = {
  update: (recordLabel) => `Update ${recordLabel}`,
  brief: () => "Brief",
  task: () => "Tasks",
  stage: () => "Stage",
};

export function CallReviewClient({
  draftId,
  recordLabel,
  metaLine,
  isClientCall,
  summary,
  transcriptText,
  rows,
}: {
  draftId: string;
  recordLabel: string;
  metaLine: string;
  isClientCall: boolean;
  summary: { whatWasDiscussed: string; theirSituationOrBrief: string; nextSteps: string; raw?: boolean };
  transcriptText: string;
  rows: Row[];
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [editingSummary, setEditingSummary] = useState(false);
  const [whatWasDiscussed, setWhatWasDiscussed] = useState(summary.whatWasDiscussed);
  const [theirSituationOrBrief, setTheirSituationOrBrief] = useState(summary.theirSituationOrBrief);
  const [nextSteps, setNextSteps] = useState(summary.nextSteps);
  const [checked, setChecked] = useState<Record<string, boolean>>(() => Object.fromEntries(rows.map((r) => [r.id, r.checkedByDefault])));
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(rows.map((r) => [r.id, r.newValue])));
  const [editingRow, setEditingRow] = useState<string | null>(null);
  const [viewTranscript, setViewTranscript] = useState(false);
  const [pending, setPending] = useState(false);

  const selectedCount = Object.values(checked).filter(Boolean).length;
  const groups = useMemo(() => {
    const byGroup = new Map<Row["group"], Row[]>();
    for (const r of rows) byGroup.set(r.group, [...(byGroup.get(r.group) ?? []), r]);
    const order: Row["group"][] = ["update", "brief", "task", "stage"];
    return order.filter((g) => byGroup.has(g)).map((g) => ({ group: g, rows: byGroup.get(g)! }));
  }, [rows]);

  async function handleSave() {
    setPending(true);
    try {
      const result = await saveCallDraftAction({
        draftId,
        summary: { whatWasDiscussed, theirSituationOrBrief, nextSteps },
        rows: rows.map((r) => ({ id: r.id, checked: Boolean(checked[r.id]), newValue: values[r.id] ?? r.newValue })),
      });
      const parts = [result.updatesCount ? `${result.updatesCount} update${result.updatesCount === 1 ? "" : "s"}` : null, result.tasksCount ? `${result.tasksCount} task${result.tasksCount === 1 ? "" : "s"}` : null].filter(Boolean);
      showToast({
        kind: "undo",
        title: "Call saved",
        body: parts.length ? parts.join(", ") : undefined,
        actionLabel: "Undo",
        onAction: () => undoCallSaveAction(result.undo),
      });
      router.push(recordHref());
    } catch {
      // Round 8 fixes #1: this used to propagate an uncaught exception (a
      // storage failure, before Vercel Blob) straight into React's generic
      // error overlay instead of a plain-English toast.
      showToast({ kind: "error", title: "Couldn't save the call. Try again.", actionLabel: "Retry", onAction: handleSave });
    } finally {
      setPending(false);
    }
  }

  function recordHref(): string {
    return "/call-notes";
  }

  const situationLabel = isClientCall ? "Their brief" : "Their situation";

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="m-0 text-[13px] text-[var(--color-muted)]">Call notes</p>
          <h1 className="mt-1 text-[28px] font-light leading-tight tracking-[-0.01em]">Call with {recordLabel}</h1>
          <p className="mt-1.5 text-[14px] text-[var(--color-ink2)]">{metaLine}</p>
        </div>
        <div className="flex items-center gap-4">
          <span className="text-[13px] text-[var(--color-ink-subtle)]">
            {selectedCount} of {rows.length} selected
          </span>
          <Button variant="secondary" onClick={() => router.push("/call-notes")}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={pending}>
            {pending ? "Saving…" : "Save"}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="rounded-[6px] border border-[var(--color-line)] bg-[var(--color-card)] p-5">
          <div className="flex items-center justify-between">
            <h2 className="m-0 text-[15px] font-semibold">Summary</h2>
            {!editingSummary ? (
              <button type="button" onClick={() => setEditingSummary(true)} className="flex items-center gap-1.5 text-[13px] text-[var(--color-ink2)]">
                <Pencil className="h-3.5 w-3.5" /> Edit
              </button>
            ) : (
              <button type="button" onClick={() => setEditingSummary(false)} className="text-[13px] text-[var(--color-accent)]">
                Done
              </button>
            )}
          </div>

          <div className="mt-4 flex flex-col gap-4">
            <SummaryField label="What was discussed" editing={editingSummary} value={whatWasDiscussed} onChange={setWhatWasDiscussed} />
            <SummaryField label={situationLabel} editing={editingSummary} value={theirSituationOrBrief} onChange={setTheirSituationOrBrief} />
            <SummaryField label="Next steps" editing={editingSummary} value={nextSteps} onChange={setNextSteps} />
          </div>

          {transcriptText ? (
            <>
              <div className="my-4 h-px bg-[var(--color-line)]" />
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[4px] border border-[var(--color-line)] text-[10px] font-semibold text-[var(--color-ink-subtle)]">TXT</span>
                  <div>
                    <p className="m-0 text-sm font-medium">Transcript</p>
                    <p className="m-0 text-xs text-[var(--color-ink-subtle)]">
                      {metaLine} · {transcriptText.trim().split(/\s+/).length.toLocaleString()} words
                    </p>
                  </div>
                </div>
                <Button variant="secondary" onClick={() => setViewTranscript(true)}>
                  View
                </Button>
              </div>
            </>
          ) : null}
        </div>

        <div className="flex flex-col gap-4">
          {groups.map(({ group, rows: groupRows }) => (
            <div key={group} className="rounded-[6px] border border-[var(--color-line)] bg-[var(--color-card)]">
              <div className="flex items-center justify-between border-b border-[var(--color-line)] px-4 py-3">
                <h3 className="m-0 text-[13.5px] font-semibold">{GROUP_HEADINGS[group](recordLabel)}</h3>
                <span className="text-[13px] text-[var(--color-ink-subtle)]">{groupRows.length}</span>
              </div>
              <div className="flex flex-col">
                {groupRows.map((r, i) => {
                  const rowChecked = Boolean(checked[r.id]);
                  const rowValue = values[r.id] ?? r.newValue;
                  return (
                    <div key={r.id} className={`flex items-start gap-3 px-4 py-3 ${i > 0 ? "border-t border-[var(--color-line)]" : ""}`}>
                      <Checkbox checked={rowChecked} onCheckedChange={(v) => setChecked((c) => ({ ...c, [r.id]: v === true }))} className="mt-0.5" />
                      <div className="min-w-0 flex-1">
                        {r.group === "task" ? (
                          // R8CallReview: the task's title is the prominent
                          // line, "owner · due date" is a muted subtitle --
                          // not click-to-edit here, since that composite
                          // text can't be safely parsed back into an owner
                          // and a date (ticking it off/on is still how you
                          // keep or drop the task).
                          <>
                            <p className="m-0 text-[14px] font-medium text-[var(--color-ink)]">{r.label}</p>
                            <p className="m-0 mt-0.5 text-[13px] text-[var(--color-ink-subtle)]">{rowValue}</p>
                          </>
                        ) : r.group === "stage" ? (
                          // R8CallReview/R8CallClient's Stage row: "old -> new", no strikethrough.
                          <>
                            {r.label ? <p className="m-0 text-[13px] text-[var(--color-ink-subtle)]">{r.label}</p> : null}
                            <p className="m-0 mt-0.5 text-[14px]">
                              <span className="text-[var(--color-ink-subtle)]">{r.oldValue}</span>
                              <span className="mx-1.5 text-[var(--color-ink-subtle)]">→</span>
                              <span className="font-semibold text-[var(--color-ink)]">{rowValue}</span>
                            </p>
                          </>
                        ) : (
                          <>
                            {r.label ? <p className="m-0 text-[13px] text-[var(--color-ink-subtle)]">{r.label}</p> : null}
                            {editingRow === r.id ? (
                              <Input
                                autoFocus
                                value={rowValue}
                                onChange={(e) => setValues((v) => ({ ...v, [r.id]: e.target.value }))}
                                onBlur={() => setEditingRow(null)}
                                onKeyDown={(e) => e.key === "Enter" && setEditingRow(null)}
                                className="mt-1 h-8"
                              />
                            ) : (
                              <button type="button" onClick={() => setEditingRow(r.id)} className="mt-0.5 block text-left text-[14px]">
                                {r.oldValue ? <span className="mr-2 text-[var(--color-ink-subtle)] line-through">{r.oldValue}</span> : null}
                                <span className="font-semibold text-[var(--color-ink)]">{rowValue}</span>
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
          {groups.length === 0 ? (
            <div className="flex items-center gap-2 rounded-[6px] border border-dashed border-[var(--color-line)] px-4 py-5 text-sm text-[var(--color-ink-subtle)]">
              <FileText className="h-4 w-4" /> Nothing else to suggest from this call.
            </div>
          ) : null}
        </div>
      </div>

      <TranscriptViewDialog open={viewTranscript} onOpenChange={setViewTranscript} title={`Call with ${recordLabel}`} text={transcriptText} />
    </div>
  );
}

function SummaryField({ label, editing, value, onChange }: { label: string; editing: boolean; value: string; onChange: (v: string) => void }) {
  return (
    <div>
      <p className="m-0 text-[12.5px] font-medium uppercase tracking-wide text-[var(--color-ink-subtle)]">{label}</p>
      {editing ? (
        <Textarea rows={3} value={value} onChange={(e) => onChange(e.target.value)} className="mt-1.5" />
      ) : (
        <p className="mt-1 text-[14.5px] leading-relaxed text-[var(--color-ink)]">{value || "Not noted"}</p>
      )}
    </div>
  );
}
