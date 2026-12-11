"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { label } from "@/lib/labels";
import { candidatePlainStatus } from "@/lib/rules";
import type { CandidateProcessStage } from "@prisma/client";
import { formatDate, formatDateTime } from "@/lib/datetime";

// Round 9 section 1: this dialog needs the finer-grained "where they are"
// wording (12 distinguishable choices to change a candidate's stage to),
// not the 7 board columns some of these collapse into -- so it reuses the
// same candidatePlainStatus() wording already shown on the Candidates tab,
// never label()/humanizeEnum's own, third set of names.
function stageLabel(stage: string): string {
  return candidatePlainStatus(stage as CandidateProcessStage).label;
}
import { InterviewDialog } from "./interview-dialog";
import { OfferDialog } from "./offer-dialog";
import { PlaceCandidateDialog } from "./place-candidate-dialog";
import { updateProcessAssessmentAction, updateCriterionScoreAction, changeProcessStageAction } from "./candidate-process-actions";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { CriterionPriority } from "@prisma/client";

const SIMPLE_STAGES = [
  "SOURCED",
  "LONGLISTED",
  "CONTACT_REQUIRED",
  "CONTACTED",
  "INTERESTED",
  "QUALIFIED",
  "SUBMITTED",
  "CLIENT_REVIEW",
  "FIRST_INTERVIEW",
  "FURTHER_INTERVIEW",
  "FINAL_INTERVIEW",
  "ON_HOLD",
];

type ProcessDetail = {
  id: string;
  stage: string;
  mandateId: string;
  mandateTitle: string;
  mandateReference: string;
  organizationName: string;
  candidatePersonId: string;
  candidateName: string;
  candidateRating: string | null;
  candidateStatus: string | null;
  overallScore: number | null;
  assessmentSummary: string | null;
  // Round 11 Pack C (C9 item 8): the mandate's own criteria replace the six fixed scores -- every
  // criterion in the mandate's order, with this candidate's score/evidence when they have one.
  mandateCriteria: { id: string; title: string; description: string; priority: CriterionPriority }[];
  criterionScores: { criterionId: string; score: number; evidence: string }[];
  risksConcerns: string | null;
  clientFeedback: string | null;
  rejectionReason: string | null;
  rejectionExplanation: string | null;
  withdrawalReason: string | null;
  withdrawalExplanation: string | null;
  stageHistory: { id: string; fromStage: string | null; toStage: string; changedAt: string; changedBy: string }[];
  interviews: { id: string; type: string; roundNumber: number; scheduledStart: string; outcome: string; locationOrLink: string | null }[];
  offers: { id: string; status: string; baseAmount: string | null; baseCurrency: string | null; offerDate: string | null }[];
  placement: { id: string; placementDate: string; status: string } | null;
};

export function ProcessDetailDialog({
  candidateProcessId,
  onClose,
  onStageChange,
}: {
  candidateProcessId: string | null;
  onClose: () => void;
  onStageChange?: (candidateProcessId: string, stage: string) => void;
}) {
  const [detail, setDetail] = useState<ProcessDetail | null>(null);
  const [offerDialogOpen, setOfferDialogOpen] = useState(false);
  const [placeDialogOpen, setPlaceDialogOpen] = useState(false);

  // Round 11 Pack C review (item 4): the assessment is one read view (Overall,
  // then each criterion) with one "Edit" link for the whole section, not a
  // per-row form each with its own Save.
  const [editingAssessment, setEditingAssessment] = useState(false);
  const [savingAssessment, setSavingAssessment] = useState(false);
  const [overallScoreInput, setOverallScoreInput] = useState("");
  const [overallSummaryInput, setOverallSummaryInput] = useState("");
  const [criterionInputs, setCriterionInputs] = useState<Record<string, { score: string; evidence: string }>>({});

  const load = useCallback(() => {
    if (!candidateProcessId) return;
    fetch(`/api/candidate-processes/${candidateProcessId}`)
      .then((r) => r.json())
      .then((data: ProcessDetail) => {
        setDetail(data);
        setOverallScoreInput(data.overallScore != null ? String(data.overallScore) : "");
        setOverallSummaryInput(data.assessmentSummary ?? "");
        setCriterionInputs(
          Object.fromEntries(
            data.mandateCriteria.map((c) => {
              const s = data.criterionScores.find((sc) => sc.criterionId === c.id);
              return [c.id, { score: s?.score != null ? String(s.score) : "", evidence: s?.evidence ?? "" }];
            }),
          ),
        );
      });
  }, [candidateProcessId]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleSaveAssessment() {
    if (!detail) return;
    setSavingAssessment(true);
    try {
      const overallForm = new FormData();
      overallForm.set("candidateProcessId", detail.id);
      overallForm.set("overallScore", overallScoreInput);
      overallForm.set("assessmentSummary", overallSummaryInput);
      await updateProcessAssessmentAction(overallForm);

      for (const c of detail.mandateCriteria) {
        const input = criterionInputs[c.id];
        if (!input || !input.score.trim()) continue;
        const criterionForm = new FormData();
        criterionForm.set("candidateProcessId", detail.id);
        criterionForm.set("criterionId", c.id);
        criterionForm.set("score", input.score);
        criterionForm.set("evidence", input.evidence);
        await updateCriterionScoreAction(criterionForm);
      }

      setEditingAssessment(false);
      load();
    } finally {
      setSavingAssessment(false);
    }
  }

  if (!candidateProcessId) return null;
  const loading = !detail || detail.id !== candidateProcessId;

  return (
    <Dialog open={candidateProcessId !== null} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{detail ? detail.candidateName : "Loading…"}</DialogTitle>
        </DialogHeader>
        {loading || !detail ? (
          <p className="py-8 text-center text-sm text-[var(--color-ink-subtle)]">Loading…</p>
        ) : (
          <div className="flex flex-col gap-5">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Link href={`/people/${detail.candidatePersonId}`} className="text-[var(--color-accent)]">
                View full candidate profile
              </Link>
              {SIMPLE_STAGES.includes(detail.stage) ? (
                <Select
                  value={detail.stage}
                  onValueChange={(toStage) =>
                    changeProcessStageAction({ candidateProcessId: detail.id, toStage }).then(() => {
                      onStageChange?.(detail.id, toStage);
                      load();
                    })
                  }
                >
                  <SelectTrigger aria-label="Change candidate stage" className="h-7 w-48 text-xs">
                    <SelectValue placeholder={stageLabel(detail.stage)} />
                  </SelectTrigger>
                  <SelectContent>
                    {SIMPLE_STAGES.map((s) => (
                      <SelectItem key={s} value={s}>
                        {stageLabel(s)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Badge>{stageLabel(detail.stage)}</Badge>
              )}
              {detail.candidateRating ? <Badge>{label(detail.candidateRating)}</Badge> : null}
            </div>
            <p className="text-xs text-[var(--color-ink-subtle)]">
              {detail.mandateTitle} · {detail.organizationName}
            </p>

            {detail.rejectionReason ? (
              <p className="rounded-md bg-[var(--color-status-neutral-bg)] px-3 py-2 text-sm text-[var(--color-status-neutral-ink)]">
                Rejected: {label(detail.rejectionReason)} {detail.rejectionExplanation ? `· ${detail.rejectionExplanation}` : ""}
              </p>
            ) : null}
            {detail.withdrawalReason ? (
              <p className="rounded-md bg-[var(--color-status-neutral-bg)] px-3 py-2 text-sm text-[var(--color-status-neutral-ink)]">
                Withdrawn: {label(detail.withdrawalReason)} {detail.withdrawalExplanation ? `· ${detail.withdrawalExplanation}` : ""}
              </p>
            ) : null}

            <div>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-sm font-semibold">Assessment against the brief</h3>
                {editingAssessment ? (
                  <button type="button" onClick={() => { setEditingAssessment(false); load(); }} className="text-[13px] text-[var(--color-accent)]">
                    Cancel
                  </button>
                ) : (
                  <button type="button" onClick={() => setEditingAssessment(true)} className="text-[13px] text-[var(--color-accent)]">
                    Edit
                  </button>
                )}
              </div>
              <div className="flex flex-col gap-4">
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <span className="text-[13px] font-medium">Overall</span>
                    {editingAssessment ? (
                      <Input
                        type="number"
                        min={1}
                        max={10}
                        value={overallScoreInput}
                        onChange={(e) => setOverallScoreInput(e.target.value)}
                        className="h-8 w-14 shrink-0 text-center text-[16px] font-medium"
                      />
                    ) : (
                      <span className="w-14 shrink-0 text-right text-[16px] font-medium">{detail.overallScore ?? ""}</span>
                    )}
                  </div>
                  {editingAssessment ? (
                    <Textarea value={overallSummaryInput} onChange={(e) => setOverallSummaryInput(e.target.value)} rows={3} className="mt-1" />
                  ) : (
                    <p className="mt-1 whitespace-pre-wrap text-[13.5px] leading-[22px] text-[var(--color-ink-muted)]">{detail.assessmentSummary}</p>
                  )}
                </div>

                {detail.mandateCriteria.length === 0 ? (
                  <p className="text-sm text-[var(--color-ink-subtle)]">No assessment criteria yet.</p>
                ) : (
                  detail.mandateCriteria.map((c) => {
                    const input = criterionInputs[c.id] ?? { score: "", evidence: "" };
                    return (
                      <div key={c.id} className="border-t border-[var(--color-line)] pt-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <span className="text-[13px] font-medium">{c.title}</span>
                            <span className="ml-2 text-xs text-[var(--color-ink-subtle)]">{label(c.priority)}</span>
                          </div>
                          {editingAssessment ? (
                            <Input
                              type="number"
                              min={1}
                              max={10}
                              value={input.score}
                              onChange={(e) => setCriterionInputs((prev) => ({ ...prev, [c.id]: { ...input, score: e.target.value } }))}
                              className="h-8 w-14 shrink-0 text-center text-[16px]"
                            />
                          ) : (
                            <span className="w-14 shrink-0 text-right text-[16px]">{input.score}</span>
                          )}
                        </div>
                        {editingAssessment ? (
                          <Textarea
                            value={input.evidence}
                            onChange={(e) => setCriterionInputs((prev) => ({ ...prev, [c.id]: { ...input, evidence: e.target.value } }))}
                            rows={3}
                            placeholder="Not scored yet"
                            className="mt-1"
                          />
                        ) : (
                          <p className="mt-1 whitespace-pre-wrap text-[13.5px] leading-[22px] text-[var(--color-ink-muted)]">{input.evidence || "Not scored yet."}</p>
                        )}
                      </div>
                    );
                  })
                )}

                {editingAssessment ? (
                  <div>
                    <Button type="button" onClick={handleSaveAssessment} disabled={savingAssessment}>
                      {savingAssessment ? "Saving…" : "Save"}
                    </Button>
                  </div>
                ) : null}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label>Client feedback</Label>
              <form action={async (fd) => { await updateProcessAssessmentAction(fd); load(); }} className="flex flex-col gap-1.5">
                <input type="hidden" name="candidateProcessId" value={detail.id} />
                <Textarea name="clientFeedback" rows={2} defaultValue={detail.clientFeedback ?? ""} />
                <div>
                  <Button type="submit" variant="secondary" className="h-7 px-2 text-xs">
                    Save
                  </Button>
                </div>
              </form>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-sm font-semibold">Interviews</h3>
                <InterviewDialog candidateProcessId={detail.id} onScheduled={load} />
              </div>
              {detail.interviews.length === 0 ? (
                <p className="text-sm text-[var(--color-ink-subtle)]">No interviews scheduled.</p>
              ) : (
                <ul className="flex flex-col gap-1.5">
                  {detail.interviews.map((i) => (
                    <li key={i.id} className="flex items-center justify-between text-sm">
                      <span>Round {i.roundNumber} · {label(i.type)}</span>
                      <span className="text-xs text-[var(--color-ink-subtle)]">
                        {formatDateTime(new Date(i.scheduledStart))} · {label(i.outcome)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-sm font-semibold">Offer</h3>
                {detail.stage !== "PLACED" ? (
                  <Button variant="secondary" onClick={() => setOfferDialogOpen(true)}>
                    Create offer
                  </Button>
                ) : null}
              </div>
              {detail.offers.length === 0 ? (
                <p className="text-sm text-[var(--color-ink-subtle)]">No offer yet.</p>
              ) : (
                <ul className="flex flex-col gap-1.5">
                  {detail.offers.map((o) => (
                    <li key={o.id} className="flex items-center justify-between text-sm">
                      <span>{o.baseAmount ? `${o.baseCurrency} ${o.baseAmount}` : ""}</span>
                      <Badge>{label(o.status)}</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {detail.placement ? (
              <p className="rounded-md bg-[var(--color-status-success-bg)] px-3 py-2 text-sm text-[var(--color-status-success-ink)]">
                Placed on {formatDate(new Date(detail.placement.placementDate))} · {label(detail.placement.status)}
              </p>
            ) : detail.stage !== "REJECTED" && detail.stage !== "WITHDRAWN" ? (
              <div>
                <Button onClick={() => setPlaceDialogOpen(true)}>
                  Mark as Placed
                </Button>
              </div>
            ) : null}

            <div>
              <h3 className="mb-2 text-sm font-semibold">Stage history</h3>
              <ul className="flex flex-col gap-1">
                {detail.stageHistory.map((h) => (
                  <li key={h.id} className="flex items-center justify-between text-xs text-[var(--color-ink-subtle)]">
                    <span>
                      {h.fromStage ? `${stageLabel(h.fromStage)} → ` : ""}
                      {stageLabel(h.toStage)}
                    </span>
                    <span>
                      {formatDateTime(new Date(h.changedAt))} · {h.changedBy}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </DialogContent>

      <OfferDialog
        open={offerDialogOpen}
        candidateProcessId={offerDialogOpen ? detail?.id ?? null : null}
        onClose={() => setOfferDialogOpen(false)}
        onDone={() => {
          setOfferDialogOpen(false);
          if (detail) onStageChange?.(detail.id, "OFFER");
          load();
        }}
      />
      <PlaceCandidateDialog
        open={placeDialogOpen}
        candidateProcessId={placeDialogOpen ? detail?.id ?? null : null}
        onClose={() => setPlaceDialogOpen(false)}
        onDone={() => {
          setPlaceDialogOpen(false);
          if (detail) onStageChange?.(detail.id, "PLACED");
          load();
        }}
      />
    </Dialog>
  );
}
