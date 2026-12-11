"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Phone, UploadCloud } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { DateMenu } from "@/components/ui/date-menu";
import { formatInLondon, londonDateTimeToUtc } from "@/lib/datetime";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { useToast } from "@/components/shell/toast-provider";
import { CANDIDATE_SITUATION_HEADINGS, CLIENT_SITUATION_HEADINGS } from "@/lib/call-summary-headings";
import { WithPicker, type PersonOption } from "./with-picker";
import {
  extractTranscriptTextAction,
  readCallNotesAction,
  saveCallWithoutAiAction,
  saveCallDraftAction,
  cancelCallDraftAction,
  undoCallSaveAction,
  type RecordContextInput,
  type ReadCallNotesResult,
} from "./actions";
import type { CallReadSummary, SummarySection } from "@/lib/call-transcript-ai";
import type { SuggestionRow } from "@/lib/call-notes-suggestions";
import { TranscriptViewDialog } from "./transcript-view-dialog";
import { MandateBriefReview } from "./mandate-brief-review";
import { MandateCandidateReview } from "./mandate-candidate-review";

function nowDateStr() {
  // Round 8 fixes #2: London time, not the browser's -- this is what was
  // showing the wrong hour (e.g. 05:08 at 17:08) whenever the machine
  // running this wasn't itself on UK time.
  return formatInLondon(new Date(), "yyyy-MM-dd");
}
function nowTimeStr() {
  return formatInLondon(new Date(), "HH:mm");
}

type Step = "paste" | "reading" | "review";

/**
 * Round 11 Pack C (C7): paste, read and review all happen in this one
 * pop-up now -- "Read call" no longer navigates to /call-notes/[id] (that
 * page and review-client.tsx are kept, unchanged, for the batch page only).
 */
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
  const [step, setStep] = useState<Step>("paste");
  const [withIds, setWithIds] = useState<string[]>(withPeopleDefault.map((p) => p.id));
  const [dateStr, setDateStr] = useState(nowDateStr());
  const [timeStr, setTimeStr] = useState(nowTimeStr());
  const [text, setText] = useState("");
  const [fileError, setFileError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [review, setReview] = useState<ReadCallNotesResult | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const allPeopleWithDefaults = mergeWithDefaults(allPeople, withPeopleDefault);
  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;

  function reset() {
    setStep("paste");
    setWithIds(withPeopleDefault.map((p) => p.id));
    setDateStr(nowDateStr());
    setTimeStr(nowTimeStr());
    setText("");
    setFileError(null);
    setReview(null);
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
    return londonDateTimeToUtc(dateStr, timeStr).toISOString();
  }

  async function handleReadCall() {
    setStep("reading");
    try {
      const result = await readCallNotesAction({ withPersonIds: withIds, occurredAt: occurredAtIso(), transcriptText: text, recordContext });
      setReview(result);
      setStep("review");
    } catch {
      // Round 8 fixes #1: never surface a raw server error in the toast.
      setStep("paste");
      showToast({ kind: "error", title: "Couldn't read the call. Try again.", actionLabel: "Retry", onAction: handleReadCall });
    }
  }

  async function handleSaveWithoutAi() {
    setSaving(true);
    try {
      const result = await saveCallWithoutAiAction({ withPersonIds: withIds, occurredAt: occurredAtIso(), transcriptText: text, recordContext });
      setOpen(false);
      reset();
      showToast({ kind: "undo", title: "Call saved", actionLabel: "Undo", onAction: () => undoCallSaveAction(result.undo) });
      router.refresh();
    } catch {
      showToast({ kind: "error", title: "Couldn't save the call. Try again.", actionLabel: "Retry", onAction: handleSaveWithoutAi });
    } finally {
      setSaving(false);
    }
  }

  function handleReviewCancel() {
    if (review) void cancelCallDraftAction(review.draftId);
    setOpen(false);
    reset();
  }

  function handleReviewSaved() {
    setOpen(false);
    reset();
    router.refresh();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (!v) {
          if (step === "review" && review) void cancelCallDraftAction(review.draftId);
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
      <DialogContent
        className={step === "review" ? (review?.reviewVariant === "mandate-client" || review?.reviewVariant === "mandate-candidate" ? "max-w-[1000px]" : "max-w-[920px]") : "max-w-[880px]"}
      >
        {step === "paste" ? (
          <>
            <DialogHeader>
              <DialogTitle>Add call notes</DialogTitle>
            </DialogHeader>

            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_200px]">
                <div>
                  <Label>Who was on the call</Label>
                  <WithPicker people={allPeopleWithDefaults} value={withIds} onChange={setWithIds} />
                </div>
                <div>
                  <Label>When</Label>
                  <DateMenu value={dateStr} onChange={setDateStr} time={timeStr} onTimeChange={setTimeStr} className="h-10" />
                </div>
              </div>

              <div>
                <Label>Transcript or notes</Label>
                <Textarea value={text} onChange={(e) => setText(e.target.value)} className="h-[440px] resize-none overflow-y-auto" />
                <div className="mt-1.5 flex items-center justify-between text-[13px] text-[var(--color-ink-subtle)]">
                  <button type="button" onClick={() => fileInputRef.current?.click()} className="flex items-center gap-1.5 hover:text-[var(--color-ink)] hover:underline">
                    <UploadCloud className="h-3.5 w-3.5" />
                    Upload a file instead
                  </button>
                  <span>{wordCount.toLocaleString()} words</span>
                </div>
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
                {fileError ? <p className="mt-1 text-sm text-[var(--color-warn)]">{fileError}</p> : null}
              </div>
            </div>

            <DialogFooter className="items-center sm:justify-between">
              {aiConfigured ? (
                <button type="button" onClick={handleSaveWithoutAi} disabled={saving} className="text-[13.5px] text-[var(--color-ink2)] underline-offset-2 hover:underline">
                  Save as a note only
                </button>
              ) : (
                <span />
              )}
              <div className="flex gap-2">
                <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
                  Cancel
                </Button>
                {aiConfigured ? (
                  <Button onClick={handleReadCall} disabled={!text.trim()}>
                    Read call
                  </Button>
                ) : (
                  <Button onClick={handleSaveWithoutAi} disabled={saving}>
                    {saving ? "Saving…" : "Save"}
                  </Button>
                )}
              </div>
            </DialogFooter>
          </>
        ) : null}

        {step === "reading" ? (
          <>
            <DialogHeader>
              <DialogTitle>Add call notes</DialogTitle>
            </DialogHeader>
            <div className="flex flex-col items-center justify-center gap-3 py-24 text-center">
              <div className="h-8 w-8 animate-spin rounded-full border-2 border-[var(--color-line)] border-t-[var(--color-ink2)]" />
              <p className="text-sm text-[var(--color-ink-subtle)]">Reading the call…</p>
            </div>
          </>
        ) : null}

        {step === "review" && review ? (
          review.reviewVariant === "mandate-client" && recordContext.mandateId ? (
            <MandateBriefReview review={review} mandateId={recordContext.mandateId} onBackToTranscript={() => setStep("paste")} onCancel={handleReviewCancel} onSaved={handleReviewSaved} />
          ) : review.reviewVariant === "mandate-candidate" && recordContext.mandateId ? (
            <MandateCandidateReview review={review} mandateId={recordContext.mandateId} onBackToTranscript={() => setStep("paste")} onCancel={handleReviewCancel} onSaved={handleReviewSaved} />
          ) : (
            <ReviewStep review={review} onBackToTranscript={() => setStep("paste")} onCancel={handleReviewCancel} onSaved={handleReviewSaved} />
          )
        ) : null}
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

function toLines(bullets: string[]): string {
  return bullets.join("\n");
}
function fromLines(text: string): string[] {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
}

/**
 * Round 11 Pack C (C7 item 2): the review step, in the same pop-up --
 * matches R11CallReview.png's flatter layout (one "Suggested updates" list
 * merging the "update" and "brief" suggestion groups, a separate "Tasks"
 * list below it; no per-group boxes or count badges), unlike the batch
 * page's own CallReviewClient, which keeps its existing fuller layout
 * unchanged.
 */
function ReviewStep({
  review,
  onBackToTranscript,
  onCancel,
  onSaved,
}: {
  review: ReadCallNotesResult;
  onBackToTranscript: () => void;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const { showToast } = useToast();
  const headings = review.isClientCall ? CLIENT_SITUATION_HEADINGS : CANDIDATE_SITUATION_HEADINGS;
  const situationLabel = review.isClientCall ? "Their brief" : "Their situation";

  const [editingSummary, setEditingSummary] = useState(false);
  const [whatWasDiscussed, setWhatWasDiscussed] = useState(review.summary.whatWasDiscussed);
  const [situationText, setSituationText] = useState<Record<string, string>>(() => {
    const byHeading = new Map(review.summary.situationSections.map((s) => [s.heading, s.bullets]));
    return Object.fromEntries(headings.map((h) => [h.heading, toLines(byHeading.get(h.heading) ?? [])]));
  });
  const [nextStepsText, setNextStepsText] = useState(toLines(review.summary.nextSteps));
  const [checked, setChecked] = useState<Record<string, boolean>>(() => Object.fromEntries(review.rows.map((r) => [r.id, r.checkedByDefault])));
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(review.rows.map((r) => [r.id, r.newValue])));
  const [editingRow, setEditingRow] = useState<string | null>(null);
  const [viewTranscript, setViewTranscript] = useState(false);
  const [pending, setPending] = useState(false);

  const situationSections: SummarySection[] = headings.map((h) => ({ heading: h.heading, bullets: fromLines(situationText[h.heading] ?? "") })).filter((s) => s.bullets.length > 0);
  const nextSteps = fromLines(nextStepsText);

  const updateAndBriefRows = review.rows.filter((r) => r.group === "update" || r.group === "brief" || r.group === "criterion");
  const taskRows = review.rows.filter((r) => r.group === "task" || r.group === "stage");

  function rowPrefix(r: SuggestionRow): string {
    if (r.group === "brief") return "Brief";
    if (r.group === "criterion") return "Criterion";
    if (r.group === "stage") return "Stage";
    return "Update";
  }

  async function handleSave() {
    setPending(true);
    try {
      const summary: CallReadSummary = { whatWasDiscussed, situationSections, nextSteps };
      const result = await saveCallDraftAction({
        draftId: review.draftId,
        summary,
        rows: review.rows.map((r) => ({ id: r.id, checked: Boolean(checked[r.id]), newValue: values[r.id] ?? r.newValue })),
      });
      const parts = [
        result.updatesCount ? `${result.updatesCount} update${result.updatesCount === 1 ? "" : "s"}` : null,
        result.tasksCount ? `${result.tasksCount} task${result.tasksCount === 1 ? "" : "s"}` : null,
      ].filter(Boolean);
      showToast({ kind: "undo", title: "Call saved", body: parts.length ? parts.join(", ") : undefined, actionLabel: "Undo", onAction: () => undoCallSaveAction(result.undo) });
      onSaved();
    } catch {
      showToast({ kind: "error", title: "Couldn't save the call. Try again.", actionLabel: "Retry", onAction: handleSave });
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Review call</DialogTitle>
      </DialogHeader>
      <p className="text-[13.5px] text-[var(--color-ink2)]">{review.metaLine ? `${review.metaLine} · ${review.recordLabel}` : review.recordLabel}</p>

      <div className="mt-2 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div>
          <div className="flex items-center justify-between">
            <h3 className="m-0 text-[15px] font-semibold">Summary</h3>
            {!editingSummary ? (
              <button type="button" onClick={() => setEditingSummary(true)} className="text-[13px] text-[var(--color-ink2)]">
                Edit
              </button>
            ) : (
              <button type="button" onClick={() => setEditingSummary(false)} className="text-[13px] text-[var(--color-accent)]">
                Done
              </button>
            )}
          </div>

          <div className="mt-3 flex flex-col gap-4">
            {!review.summary.raw ? (
              <>
                <SummaryField label="What was discussed" editing={editingSummary} value={whatWasDiscussed} onChange={setWhatWasDiscussed} rows={3} />

                {editingSummary ? (
                  <div>
                    <p className="m-0 text-[12.5px] font-medium text-[var(--color-ink-subtle)]">{situationLabel}</p>
                    <div className="mt-2 flex flex-col gap-3">
                      {headings.map((h) => (
                        <div key={h.key}>
                          <label className="m-0 text-[13px] font-medium text-[var(--color-ink2)]">{h.heading}</label>
                          <Textarea
                            rows={2}
                            placeholder="One bullet per line"
                            value={situationText[h.heading] ?? ""}
                            onChange={(e) => setSituationText((prev) => ({ ...prev, [h.heading]: e.target.value }))}
                            className="mt-1"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                ) : situationSections.length > 0 ? (
                  <div>
                    <p className="m-0 text-[12.5px] font-medium text-[var(--color-ink-subtle)]">{situationLabel}</p>
                    <ul className="m-0 mt-1 list-disc pl-5 text-[14.5px] leading-relaxed text-[var(--color-ink)]">
                      {situationSections
                        .flatMap((s) => s.bullets)
                        .map((b, i) => (
                          <li key={i}>{b}</li>
                        ))}
                    </ul>
                  </div>
                ) : null}

                {editingSummary ? (
                  <div>
                    <p className="m-0 text-[12.5px] font-medium text-[var(--color-ink-subtle)]">Next steps</p>
                    <Textarea rows={3} placeholder="One step per line" value={nextStepsText} onChange={(e) => setNextStepsText(e.target.value)} className="mt-1.5" />
                  </div>
                ) : nextSteps.length > 0 ? (
                  <div>
                    <p className="m-0 text-[12.5px] font-medium text-[var(--color-ink-subtle)]">Next steps</p>
                    <ul className="m-0 mt-1 list-disc pl-5 text-[14.5px] leading-relaxed text-[var(--color-ink)]">
                      {nextSteps.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </>
            ) : (
              <SummaryField label="Summary" editing={editingSummary} value={whatWasDiscussed} onChange={setWhatWasDiscussed} rows={6} />
            )}
          </div>

          {review.transcriptText ? (
            <button type="button" onClick={() => setViewTranscript(true)} className="mt-4 text-[13.5px] text-[var(--color-accent)] underline-offset-2 hover:underline">
              Transcript
            </button>
          ) : null}
        </div>

        <div className="flex flex-col gap-5">
          <div>
            <h3 className="m-0 mb-2 text-[13.5px] font-semibold">Suggested updates</h3>
            {updateAndBriefRows.length > 0 ? (
              <div className="flex flex-col">
                {updateAndBriefRows.map((r, i) => (
                  <SuggestionRowView
                    key={r.id}
                    r={r}
                    prefix={rowPrefix(r)}
                    bordered={i > 0}
                    checked={Boolean(checked[r.id])}
                    value={values[r.id] ?? r.newValue}
                    editing={editingRow === r.id}
                    onCheckedChange={(v) => setChecked((c) => ({ ...c, [r.id]: v }))}
                    onStartEdit={() => setEditingRow(r.id)}
                    onStopEdit={() => setEditingRow(null)}
                    onValueChange={(v) => setValues((vals) => ({ ...vals, [r.id]: v }))}
                  />
                ))}
              </div>
            ) : (
              <p className="text-sm text-[var(--color-ink-subtle)]">Nothing to suggest from this call.</p>
            )}
          </div>

          <div>
            <h3 className="m-0 mb-2 text-[13.5px] font-semibold">Tasks</h3>
            {taskRows.length > 0 ? (
              <div className="flex flex-col">
                {taskRows.map((r, i) => (
                  <SuggestionRowView
                    key={r.id}
                    r={r}
                    prefix={null}
                    bordered={i > 0}
                    checked={Boolean(checked[r.id])}
                    value={values[r.id] ?? r.newValue}
                    editing={editingRow === r.id}
                    onCheckedChange={(v) => setChecked((c) => ({ ...c, [r.id]: v }))}
                    onStartEdit={() => setEditingRow(r.id)}
                    onStopEdit={() => setEditingRow(null)}
                    onValueChange={(v) => setValues((vals) => ({ ...vals, [r.id]: v }))}
                  />
                ))}
              </div>
            ) : (
              <p className="text-sm text-[var(--color-ink-subtle)]">No tasks from this call.</p>
            )}
          </div>
        </div>
      </div>

      <DialogFooter className="items-center sm:justify-between">
        <button type="button" onClick={onBackToTranscript} className="text-[13.5px] text-[var(--color-ink2)] underline-offset-2 hover:underline">
          Back to transcript
        </button>
        <div className="flex gap-2">
          <Button type="button" variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={pending}>
            {pending ? "Saving…" : "Save call"}
          </Button>
        </div>
      </DialogFooter>

      <TranscriptViewDialog open={viewTranscript} onOpenChange={setViewTranscript} title={`Call with ${review.recordLabel}`} text={review.transcriptText} />
    </>
  );
}

function SuggestionRowView({
  r,
  prefix,
  bordered,
  checked,
  value,
  editing,
  onCheckedChange,
  onStartEdit,
  onStopEdit,
  onValueChange,
}: {
  r: SuggestionRow;
  prefix: string | null;
  bordered: boolean;
  checked: boolean;
  value: string;
  editing: boolean;
  onCheckedChange: (v: boolean) => void;
  onStartEdit: () => void;
  onStopEdit: () => void;
  onValueChange: (v: string) => void;
}) {
  const topLabel = prefix ? `${prefix} · ${r.label}` : r.label;
  return (
    <div className={`flex items-start gap-3 py-2.5 ${bordered ? "border-t border-[var(--color-line)]" : ""}`}>
      <Checkbox checked={checked} onCheckedChange={(v) => onCheckedChange(v === true)} className="mt-0.5" />
      <div className="min-w-0 flex-1">
        {r.group === "task" ? (
          <>
            <p className="m-0 text-[14px] font-medium text-[var(--color-ink)]">{r.label}</p>
            <p className="m-0 mt-0.5 text-[13px] text-[var(--color-ink-subtle)]">{value}</p>
          </>
        ) : r.group === "stage" ? (
          <>
            {topLabel ? <p className="m-0 text-[13px] text-[var(--color-ink-subtle)]">{topLabel}</p> : null}
            <p className="m-0 mt-0.5 text-[14px]">
              <span className="text-[var(--color-ink-subtle)]">{r.oldValue}</span>
              <span className="mx-1.5 text-[var(--color-ink-subtle)]">→</span>
              <span className="font-semibold text-[var(--color-ink)]">{value}</span>
            </p>
          </>
        ) : (
          <>
            {topLabel ? <p className="m-0 text-[13px] text-[var(--color-ink-subtle)]">{topLabel}</p> : null}
            {editing ? (
              <Input autoFocus value={value} onChange={(e) => onValueChange(e.target.value)} onBlur={onStopEdit} onKeyDown={(e) => e.key === "Enter" && onStopEdit()} className="mt-1 h-8" />
            ) : (
              <button type="button" onClick={onStartEdit} className="mt-0.5 block text-left text-[14px]">
                {r.oldValue ? <span className="mr-2 text-[var(--color-ink-subtle)] line-through">{r.oldValue}</span> : null}
                <span className="font-semibold text-[var(--color-ink)]">{value}</span>
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function SummaryField({ label, editing, value, onChange, rows = 3 }: { label: string; editing: boolean; value: string; onChange: (v: string) => void; rows?: number }) {
  if (!editing && !value) return null; // Round 8 fixes: hide an empty section, never show "Not noted".
  return (
    <div>
      <p className="m-0 text-[12.5px] font-medium text-[var(--color-ink-subtle)]">{label}</p>
      {editing ? (
        <Textarea rows={rows} value={value} onChange={(e) => onChange(e.target.value)} className="mt-1.5" />
      ) : (
        <p className="mt-1 text-[14.5px] leading-relaxed text-[var(--color-ink)]">{value}</p>
      )}
    </div>
  );
}
