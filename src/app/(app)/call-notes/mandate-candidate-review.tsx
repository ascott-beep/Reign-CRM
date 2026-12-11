"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { useToast } from "@/components/shell/toast-provider";
import { CANDIDATE_SITUATION_HEADINGS } from "@/lib/call-summary-headings";
import { saveCandidateAssessmentReviewAction, type CriterionScoreInput } from "./call-review-actions";
import type { ReadCallNotesResult } from "./actions";
import { TranscriptViewDialog } from "./transcript-view-dialog";

type ScoreRow = { criterionId: string; title: string; priority: string; score: number; evidence: string };

/**
 * Round 11 Pack C (C9 items 4-7): the mandate-dedicated "Review call" body
 * for a candidate call -- R11CandidateCallReview.png's three-column summary
 * and "Assessment against the brief" (Overall, then one row per criterion),
 * shown instead of the generic ReviewStep whenever a candidate's call on a
 * mandate is read. No "Suggested updates"/"Tasks" sections here -- same
 * simplification C8's own mandate-dedicated review already made for a
 * client call, and there is no per-row ticking either: C9's brief has Adam
 * edit a score or paragraph, never opt a criterion out of being saved.
 */
export function MandateCandidateReview({
  review,
  mandateId,
  onBackToTranscript,
  onCancel,
  onSaved,
}: {
  review: ReadCallNotesResult;
  mandateId: string;
  onBackToTranscript: () => void;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const { showToast } = useToast();

  const [editingSummary, setEditingSummary] = useState(false);
  const [whatWasDiscussed, setWhatWasDiscussed] = useState(review.summary.whatWasDiscussed);
  const [situationText, setSituationText] = useState<Record<string, string>>(() => {
    const byHeading = new Map(review.summary.situationSections.map((s) => [s.heading, s.bullets]));
    return Object.fromEntries(CANDIDATE_SITUATION_HEADINGS.map((h) => [h.heading, (byHeading.get(h.heading) ?? []).join("\n")]));
  });
  const [nextStepsText, setNextStepsText] = useState(review.summary.nextSteps.join("\n"));

  const [editingAssessment, setEditingAssessment] = useState(false);
  const [overallScore, setOverallScore] = useState(review.overallScore ?? 5);
  const [overallEvidence, setOverallEvidence] = useState(review.overallEvidence ?? "");
  const [scores, setScores] = useState<ScoreRow[]>(() => {
    const byId = new Map((review.criteriaScores ?? []).map((s) => [s.criterionId, s]));
    return (review.criteriaForScoring ?? []).map((c) => {
      const s = byId.get(c.id);
      return { criterionId: c.id, title: c.title, priority: c.priority, score: s?.score ?? 5, evidence: s?.evidence ?? "Not scored yet." };
    });
  });

  const [viewTranscript, setViewTranscript] = useState(false);
  const [pending, setPending] = useState(false);

  const situationBullets = CANDIDATE_SITUATION_HEADINGS.flatMap((h) => (situationText[h.heading] ?? "").split("\n").map((l) => l.trim()).filter(Boolean));
  const nextSteps = nextStepsText.split("\n").map((l) => l.trim()).filter(Boolean);
  const hasCriteria = (review.criteriaForScoring ?? []).length > 0;

  function updateScore(criterionId: string, patch: Partial<ScoreRow>) {
    setScores((prev) => prev.map((s) => (s.criterionId === criterionId ? { ...s, ...patch } : s)));
  }

  async function handleSave() {
    setPending(true);
    try {
      const criteriaScores: CriterionScoreInput[] = scores.map((s) => ({ criterionId: s.criterionId, score: s.score, evidence: s.evidence }));
      await saveCandidateAssessmentReviewAction({
        draftId: review.draftId,
        mandateId,
        summary: { whatWasDiscussed, situationSections: CANDIDATE_SITUATION_HEADINGS.map((h) => ({ heading: h.heading, bullets: (situationText[h.heading] ?? "").split("\n").map((l) => l.trim()).filter(Boolean) })).filter((s) => s.bullets.length > 0), nextSteps },
        criteriaScores,
        overallScore,
        overallEvidence,
      });
      showToast({ kind: "success", title: "Call saved" });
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
      <p className="text-[13.5px] text-[var(--color-ink2)]">
        With <span className="font-medium text-[var(--color-ink)]">{review.withNames}</span> · {review.dateTimeLabel}
        {review.roleAtOrgLabel ? ` · ${review.roleAtOrgLabel}` : ""}
      </p>

      <div className="mt-2 flex items-center justify-between">
        <h3 className="m-0 text-[15px] font-semibold">Call summary</h3>
        <div className="flex items-center gap-4">
          {review.transcriptText ? (
            <button type="button" onClick={() => setViewTranscript(true)} className="text-[13px] text-[var(--color-accent)] underline-offset-2 hover:underline">
              Transcript
            </button>
          ) : null}
          <button type="button" onClick={() => setEditingSummary((v) => !v)} className="text-[13px] text-[var(--color-ink2)]">
            {editingSummary ? "Done" : "Edit"}
          </button>
        </div>
      </div>
      <div className="mt-2 grid grid-cols-3 gap-6">
        <div className="col-span-1">
          <p className="m-0 text-[12.5px] font-medium text-[var(--color-ink-subtle)]">What was discussed</p>
          {editingSummary ? (
            <Textarea rows={5} value={whatWasDiscussed} onChange={(e) => setWhatWasDiscussed(e.target.value)} className="mt-1" />
          ) : whatWasDiscussed.trim() ? (
            <p className="m-0 mt-1 text-[13.5px] leading-[22px] text-[var(--color-ink)]">{whatWasDiscussed}</p>
          ) : (
            <p className="m-0 mt-1 text-[13.5px] leading-[22px] text-[var(--color-warn)]">
              Summary could not be written.{" "}
              <button type="button" onClick={onBackToTranscript} className="underline-offset-2 hover:underline">
                Try again
              </button>
            </p>
          )}
        </div>
        <div>
          <p className="m-0 text-[12.5px] font-medium text-[var(--color-ink-subtle)]">Their situation</p>
          {editingSummary ? (
            <div className="mt-1 flex flex-col gap-2">
              {CANDIDATE_SITUATION_HEADINGS.map((h) => (
                <Textarea
                  key={h.key}
                  rows={2}
                  placeholder={`${h.heading} -- one bullet per line`}
                  value={situationText[h.heading] ?? ""}
                  onChange={(e) => setSituationText((prev) => ({ ...prev, [h.heading]: e.target.value }))}
                />
              ))}
            </div>
          ) : situationBullets.length > 0 ? (
            <ul className="m-0 mt-1 list-disc pl-5 text-[13.5px] leading-[22px] text-[var(--color-ink)]">
              {situationBullets.map((b, i) => (
                <li key={i}>{b}</li>
              ))}
            </ul>
          ) : (
            <p className="m-0 mt-1 text-[13.5px] text-[var(--color-ink-subtle)]">Nothing noted.</p>
          )}
        </div>
        <div>
          <p className="m-0 text-[12.5px] font-medium text-[var(--color-ink-subtle)]">Next steps</p>
          {editingSummary ? (
            <Textarea rows={5} placeholder="One step per line" value={nextStepsText} onChange={(e) => setNextStepsText(e.target.value)} className="mt-1" />
          ) : nextSteps.length > 0 ? (
            <ul className="m-0 mt-1 list-disc pl-5 text-[13.5px] leading-[22px] text-[var(--color-ink)]">
              {nextSteps.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
          ) : (
            <p className="m-0 mt-1 text-[13.5px] text-[var(--color-ink-subtle)]">Nothing noted.</p>
          )}
        </div>
      </div>

      <div className="mt-5">
        <div className="flex items-center justify-between">
          <h3 className="m-0 text-[15px] font-semibold">Assessment against the brief</h3>
          {hasCriteria ? (
            <button type="button" onClick={() => setEditingAssessment((v) => !v)} className="text-[13px] text-[var(--color-ink2)]">
              {editingAssessment ? "Done" : "Edit"}
            </button>
          ) : null}
        </div>

        {!hasCriteria ? (
          <p className="mt-2 text-[14px] text-[var(--color-ink-subtle)]">
            Add assessment criteria to this mandate to score candidates.{" "}
            <Link href={`/mandates/${mandateId}`} className="text-[var(--color-accent)] underline-offset-2 hover:underline">
              Go to the Overview
            </Link>
          </p>
        ) : (
          <div className="mt-2 flex flex-col">
            <div className="flex items-start justify-between gap-4 py-5">
              <div className="min-w-0 flex-1">
                <p className="m-0 text-[14px] font-medium text-[var(--color-ink)]">Overall</p>
                {editingAssessment ? (
                  <Textarea rows={3} value={overallEvidence} onChange={(e) => setOverallEvidence(e.target.value)} className="mt-1" />
                ) : (
                  <p className="m-0 mt-1 text-[13.5px] leading-[22px] text-[var(--color-ink-muted)]">{overallEvidence}</p>
                )}
              </div>
              {editingAssessment ? (
                <Input
                  type="number"
                  min={1}
                  max={10}
                  value={overallScore}
                  onChange={(e) => setOverallScore(Math.min(10, Math.max(1, Number(e.target.value) || 1)))}
                  className="h-9 w-16 shrink-0 text-center text-[20px] font-medium"
                />
              ) : (
                <span className="shrink-0 text-[24px] font-medium text-[var(--color-ink)]">{overallScore}</span>
              )}
            </div>
            {scores.map((s) => (
              <div key={s.criterionId} className="flex items-start justify-between gap-4 border-t border-[var(--color-line)] py-5">
                <div className="min-w-0 flex-1">
                  <p className="m-0 text-[14px] font-medium text-[var(--color-ink)]">{s.title}</p>
                  {editingAssessment ? (
                    <Textarea rows={3} value={s.evidence} onChange={(e) => updateScore(s.criterionId, { evidence: e.target.value })} className="mt-1" />
                  ) : (
                    <p className="m-0 mt-1 text-[13.5px] leading-[22px] text-[var(--color-ink-muted)]">{s.evidence}</p>
                  )}
                </div>
                {editingAssessment ? (
                  <Input
                    type="number"
                    min={1}
                    max={10}
                    value={s.score}
                    onChange={(e) => updateScore(s.criterionId, { score: Math.min(10, Math.max(1, Number(e.target.value) || 1)) })}
                    className="h-9 w-16 shrink-0 text-center text-[18px]"
                  />
                ) : (
                  <span className="shrink-0 text-[24px] text-[var(--color-ink)]">{s.score}</span>
                )}
              </div>
            ))}
          </div>
        )}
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
