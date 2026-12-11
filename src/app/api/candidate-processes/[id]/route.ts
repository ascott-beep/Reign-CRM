import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { canViewMandate, type SessionUser } from "@/lib/permissions";

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const user = session.user as SessionUser;
  const { id } = await params;

  const process = await prisma.candidateProcess.findFirst({
    where: { id, workspaceId: user.workspaceId },
    include: {
      candidatePerson: { include: { candidateProfile: true } },
      mandate: { include: { hiringOrganization: true, criteria: { orderBy: { position: "asc" } } } },
      stageHistory: { include: { changedBy: true }, orderBy: { changedAt: "desc" } },
      interviews: { orderBy: { scheduledStart: "desc" } },
      offers: { orderBy: { createdAt: "desc" } },
      placement: true,
      criterionScores: true,
    },
  });
  if (!process) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!(await canViewMandate(user, process.mandateId))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  return NextResponse.json({
    id: process.id,
    stage: process.stage,
    mandateId: process.mandateId,
    mandateTitle: process.mandate.title,
    mandateReference: process.mandate.reference,
    organizationName: process.mandate.hiringOrganization.name,
    // C14: lets the Place candidate dialog pre-fill employment type, fee and
    // guarantee from this mandate's own terms without a second round trip.
    mandate: {
      employmentType: process.mandate.employmentType,
      baseCurrency: process.mandate.baseCurrency,
      feeType: process.mandate.feeType,
      feePercentage: process.mandate.feePercentage?.toString() ?? null,
      fixedFeeAmount: process.mandate.fixedFeeAmount?.toString() ?? null,
      fixedFeeCurrency: process.mandate.fixedFeeCurrency,
      guaranteeValue: process.mandate.guaranteeValue,
      guaranteeUnit: process.mandate.guaranteeUnit,
    },
    candidatePersonId: process.candidatePersonId,
    candidateName: `${process.candidatePerson.firstName} ${process.candidatePerson.lastName}`,
    candidateRating: process.candidatePerson.candidateProfile?.rating ?? null,
    candidateStatus: process.candidatePerson.candidateProfile?.status ?? null,
    overallScore: process.overallScore,
    assessmentSummary: process.assessmentSummary,
    // Round 11 Pack C (C9 item 8): the mandate's own criteria replace the six fixed scores above --
    // every criterion is listed, in the mandate's order, whether or not this candidate has been scored on it yet.
    mandateCriteria: process.mandate.criteria.map((c) => ({ id: c.id, title: c.title, description: c.description, priority: c.priority })),
    criterionScores: process.criterionScores.map((s) => ({ criterionId: s.criterionId, score: s.score, evidence: s.evidence })),
    risksConcerns: process.risksConcerns,
    clientFeedback: process.clientFeedback,
    rejectionReason: process.rejectionReason,
    rejectionExplanation: process.rejectionExplanation,
    withdrawalReason: process.withdrawalReason,
    withdrawalExplanation: process.withdrawalExplanation,
    stageHistory: process.stageHistory.map((h) => ({
      id: h.id,
      fromStage: h.fromStage,
      toStage: h.toStage,
      changedAt: h.changedAt.toISOString(),
      changedBy: `${h.changedBy.firstName} ${h.changedBy.lastName}`,
    })),
    interviews: process.interviews.map((i) => ({
      id: i.id,
      type: i.type,
      roundNumber: i.roundNumber,
      scheduledStart: i.scheduledStart.toISOString(),
      outcome: i.outcome,
      locationOrLink: i.locationOrLink,
      clientFeedback: i.clientFeedback,
    })),
    offers: process.offers.map((o) => ({
      id: o.id,
      status: o.status,
      baseAmount: o.baseAmount?.toString() ?? null,
      baseCurrency: o.baseCurrency,
      offerDate: o.offerDate?.toISOString() ?? null,
      proposedStartDate: o.proposedStartDate?.toISOString() ?? null,
    })),
    placement: process.placement
      ? {
          id: process.placement.id,
          placementDate: process.placement.placementDate.toISOString(),
          status: process.placement.status,
        }
      : null,
  });
}
