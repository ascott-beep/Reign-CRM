import { cookies } from "next/headers";
import Link from "next/link";
import { Plus } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireUser, mandateVisibilityWhere } from "@/lib/permissions";
import { mandateViewWhere } from "@/lib/saved-views";
import { PageHeader } from "@/components/shell/page-header";
import { FixBanner } from "@/components/shell/fix-banner";
import { Button } from "@/components/ui/button";
import { formatShortDate } from "@/lib/datetime";
import { LIVE_MANDATE_STATUSES, CLOSED_MANDATE_STATUSES, mandateBoardColumn, mandateBoardCardLine, isCandidateHidden, mandateStatusLabel } from "@/lib/rules";
import { formatConvertedMoney, convertedLabel, formatMoney } from "@/lib/utils";
import { normalizeExchangeRates, convertedTotal } from "@/lib/currency";
import { DESK_COOKIE } from "@/lib/desk-cookie";
import { MandatesView } from "./mandates-view";
import type { BoardMandate } from "./mandate-board";
import type { LiveMandateListRow, ClosedMandateListRow } from "./mandates-list";
import type { Prisma } from "@prisma/client";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Mandates" };

/** Round 4 "Portfolio company" addition: pipeline cards/rows show "Client · Portfolio company" when the two differ. */
function clientLabel(m: { hiringOrganization: { name: string }; portfolioCompany: { name: string } | null }) {
  return m.portfolioCompany ? `${m.hiringOrganization.name} · ${m.portfolioCompany.name}` : m.hiringOrganization.name;
}

/** A mandate's own likely fee: the agreed fixed fee if set, else an estimate from its fee percentage and base range. */
function mandateLikelyFee(m: {
  fixedFeeAmount: unknown;
  fixedFeeCurrency: string | null;
  feePercentage: unknown;
  minBaseAmount: unknown;
  maxBaseAmount: unknown;
  baseCurrency: string | null;
}): { amount: number; currency: string } | null {
  if (m.fixedFeeAmount) return { amount: Number(m.fixedFeeAmount as { toString(): string }), currency: m.fixedFeeCurrency ?? "GBP" };
  const min = m.minBaseAmount ? Number(m.minBaseAmount as { toString(): string }) : null;
  const max = m.maxBaseAmount ? Number(m.maxBaseAmount as { toString(): string }) : null;
  const percentage = m.feePercentage ? Number(m.feePercentage as { toString(): string }) : null;
  if (percentage && (min || max)) {
    const midpoint = min && max ? (min + max) / 2 : (min ?? max ?? 0);
    return { amount: (midpoint * percentage) / 100, currency: m.baseCurrency ?? "GBP" };
  }
  return null;
}

export default async function MandatesPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const user = await requireUser();
  const sp = await searchParams;
  const display = sp.display === "list" ? "list" : "board";
  const viewId = typeof sp.view === "string" ? sp.view : undefined;

  const [activeView, workspace, cookieStore, consultants] = await Promise.all([
    viewId ? prisma.savedView.findUnique({ where: { id: viewId } }) : Promise.resolve(null),
    prisma.workspace.findUniqueOrThrow({ where: { id: user.workspaceId }, select: { defaultCurrency: true, exchangeRatesToGbp: true } }),
    cookies(),
    prisma.user.findMany({ where: { workspaceId: user.workspaceId, active: true }, select: { id: true, firstName: true, lastName: true }, orderBy: { firstName: "asc" } }),
  ]);
  const displayCurrency = workspace.defaultCurrency;
  const ratesToGbp = normalizeExchangeRates(workspace.exchangeRatesToGbp);
  const deskOptions = consultants.map((c) => ({ id: c.id, label: `${c.firstName} ${c.lastName}` }));
  const deskValue = cookieStore.get(DESK_COOKIE)?.value ?? "";

  const where: Prisma.MandateWhereInput = { workspaceId: user.workspaceId, archivedAt: null, ...mandateVisibilityWhere(user) };
  if (activeView) Object.assign(where, mandateViewWhere(activeView.filterJson as Record<string, unknown>, user.id));
  if (deskValue === "me") where.ownerId = user.id;
  else if (deskValue) where.ownerId = deskValue;

  const fix = typeof sp.fix === "string" ? sp.fix : undefined;
  if (fix === "no-hiring-manager") where.hiringManagerPersonId = null;

  const mandates = await prisma.mandate.findMany({
    where,
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      reference: true,
      title: true,
      status: true,
      priority: true,
      targetCompletionDate: true,
      filledDate: true,
      cancelledDate: true,
      fixedFeeAmount: true,
      fixedFeeCurrency: true,
      feePercentage: true,
      minBaseAmount: true,
      maxBaseAmount: true,
      baseCurrency: true,
      hiringOrganization: { select: { name: true } },
      portfolioCompany: { select: { name: true } },
      owner: { select: { firstName: true, lastName: true } },
      candidateProcesses: { select: { stage: true, candidatePerson: { select: { firstName: true, lastName: true } } } },
      primaryNextTask: { select: { title: true, dueDate: true } },
    },
  });

  const liveMandates = mandates.filter((m) => (LIVE_MANDATE_STATUSES as readonly string[]).includes(m.status));
  const closedMandatesRaw = mandates.filter((m) => (CLOSED_MANDATE_STATUSES as string[]).includes(m.status));

  const boardData: BoardMandate[] = liveMandates.map((m) => {
    const stages = m.candidateProcesses.map((p) => p.stage);
    const fee = mandateLikelyFee(m);
    return {
      id: m.id,
      reference: m.reference,
      title: m.title,
      column: mandateBoardColumn(stages),
      organizationName: clientLabel(m),
      cardLine: mandateBoardCardLine(stages),
      feeAmount: fee?.amount ?? null,
      feeCurrency: fee?.currency ?? null,
      ownerName: `${m.owner.firstName} ${m.owner.lastName}`,
    };
  });

  const liveListRows: LiveMandateListRow[] = liveMandates.map((m) => {
    const visibleStages = m.candidateProcesses.map((p) => p.stage);
    const candidateCount = visibleStages.filter((s) => !isCandidateHidden(s)).length;
    const fee = mandateLikelyFee(m);
    return {
      id: m.id,
      title: m.title,
      organizationName: clientLabel(m),
      stageLabel: mandateStatusLabel(m.status),
      candidateCount,
      feeText: fee ? formatMoney(fee.amount, fee.currency) : null,
      targetDateText: m.targetCompletionDate ? formatShortDate(m.targetCompletionDate) : null,
      ownerName: `${m.owner.firstName} ${m.owner.lastName}`,
    };
  });

  const closedListRows: ClosedMandateListRow[] = closedMandatesRaw.map((m) => {
    const placed = m.candidateProcesses.find((p) => p.stage === "PLACED");
    const fee = mandateLikelyFee(m);
    return {
      id: m.id,
      title: m.title,
      organizationName: clientLabel(m),
      outcome: mandateStatusLabel(m.status),
      placedCandidateName: placed ? `${placed.candidatePerson.firstName} ${placed.candidatePerson.lastName}` : null,
      feeText: fee ? formatMoney(fee.amount, fee.currency) : null,
      closedDateText: m.filledDate ? formatShortDate(m.filledDate) : m.cancelledDate ? formatShortDate(m.cancelledDate) : null,
      ownerName: `${m.owner.firstName} ${m.owner.lastName}`,
    };
  });

  const interviewingCount = boardData.filter((m) => m.column === "Interviews").length;
  const fees = liveMandates
    .map(mandateLikelyFee)
    .filter((f): f is { amount: number; currency: string } => f !== null)
    .map((f) => ({ amount: f.amount, currency: f.currency }));
  const feesTotal = convertedTotal(fees, displayCurrency, ratesToGbp);

  return (
    <div className="flex flex-1 flex-col gap-6">
      <PageHeader
        title="Mandates"
        description={
          <>
            {liveMandates.length} live · {interviewingCount} interviewing ·{" "}
            <span className="text-[var(--color-ink)]">{formatConvertedMoney(feesTotal.amount, feesTotal.approx, displayCurrency)}</span>{" "}
            {convertedLabel("in fees", feesTotal.approx, displayCurrency)}
          </>
        }
        actions={
          <Button asChild>
            <Link href="/mandates/new">
              <Plus className="h-[14px] w-[14px]" /> New mandate
            </Link>
          </Button>
        }
      />
      {fix === "no-hiring-manager" ? <FixBanner label="Mandates without a hiring manager" clearHref="/mandates" /> : null}
      <MandatesView
        display={fix ? "list" : display}
        liveMandates={boardData}
        liveListRows={liveListRows}
        closedListRows={closedListRows}
        deskOptions={deskOptions}
        deskValue={deskValue}
        displayCurrency={displayCurrency}
        ratesToGbp={ratesToGbp}
      />
    </div>
  );
}
