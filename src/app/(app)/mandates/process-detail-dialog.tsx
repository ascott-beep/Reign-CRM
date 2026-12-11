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

  const load = useCallback(() => {
    if (!candidateProcessId) return;
    fetch(`/api/candidate-processes/${candidateProcessId}`)
      .then((r) => r.json())
      .then((data) => setDetail(data));
  }, [candidateProcessId]);

  useEffect(() => {
    load();
  }, [load]);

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
              {detail.mandateReference} · {detail.mandateTitle} · {detail.organizationName}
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
              <h3 className="mb-2 text-sm font-semibold">Assessment against the brief</h3>
              <div className="flex flex-col gap-3">
                <form action={async (fd) => { await updateProcessAssessmentAction(fd); load(); }} className="flex items-start justify-between gap-3 rounded-md border border-[var(--color-line)] p-3">
                  <input type="hidden" name="candidateProcessId" value={detail.id} />
                  <div className="min-w-0 flex-1">
                    <Label className="text-[13px] font-medium">Overall</Label>
                    <Textarea name="assessmentSummary" rows={2} defaultValue={detail.assessmentSummary ?? ""} className="mt-1" />
                  </div>
                  <div className="flex flex-col items-center gap-1.5">
                    <Input name="overallScore" type="number" min={1} max={10} defaultValue={detail.overallScore ?? undefined} className="h-9 w-16 text-center text-[16px] font-medium" />
                    <Button type="submit" variant="secondary" className="h-7 px-2 text-xs">
                      Save
                    </Button>
                  </div>
                </form>

                {detail.mandateCriteria.length === 0 ? (
                  <p className="text-sm text-[var(--color-ink-subtle)]">No assessment criteria yet.</p>
                ) : (
                  detail.mandateCriteria.map((c) => {
                    const score = detail.criterionScores.find((s) => s.criterionId === c.id);
                    return (
                      <form
                        key={c.id}
                        action={async (fd) => {
                          await updateCriterionScoreAction(fd);
                          load();
                        }}
                        className="flex items-start justify-between gap-3 rounded-md border border-[var(--color-line)] p-3"
                      >
                        <input type="hidden" name="candidateProcessId" value={detail.id} />
                        <input type="hidden" name="criterionId" value={c.id} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <Label className="text-[13px] font-medium">{c.title}</Label>
                            <span className="shrink-0 text-xs text-[var(--color-ink-subtle)]">{label(c.priority)}</span>
                          </div>
                          <Textarea name="evidence" rows={2} defaultValue={score?.evidence ?? ""} placeholder="Not scored yet" className="mt-1" />
                        </div>
                        <div className="flex flex-col items-center gap-1.5">
                          <Input name="score" type="number" min={1} max={10} defaultValue={score?.score ?? undefined} className="h-9 w-16 text-center text-[16px]" />
                          <Button type="submit" variant="secondary" className="h-7 px-2 text-xs">
                            Save
                          </Button>
                        </div>
                      </form>
                    );
                  })
                )}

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
              </div>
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
