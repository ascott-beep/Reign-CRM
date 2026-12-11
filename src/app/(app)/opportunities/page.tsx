import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/permissions";
import { opportunityViewWhere } from "@/lib/saved-views";
import { PageHeader } from "@/components/shell/page-header";
import { FixBanner } from "@/components/shell/fix-banner";
import { formatConvertedMoney, convertedLabel } from "@/lib/utils";
import { label } from "@/lib/labels";
import { normalizeExchangeRates, convertedTotal } from "@/lib/currency";
import { OPEN_OPPORTUNITY_STAGES, CLOSED_OPPORTUNITY_STAGES, weightedOpportunityValue, daysAtStage } from "@/lib/rules";
import { DESK_COOKIE } from "@/lib/desk-cookie";
import { opportunityDisplayTitle } from "@/lib/opportunity-title";
import { OpportunitiesView } from "./opportunities-view";
import type { BoardOpportunity } from "./opportunity-board";
import type { ClosedOpportunity } from "./opportunities-view";
import type { OpportunityListRow } from "./opportunities-table";
import type { Prisma } from "@prisma/client";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Opportunities" };

/** Round 4 "Portfolio company" addition: pipeline cards/rows show "Client · Portfolio company" when the two differ. */
function clientLabel(o: { hiringOrganization: { name: string }; portfolioCompany: { name: string } | null }) {
  return o.portfolioCompany ? `${o.hiringOrganization.name} · ${o.portfolioCompany.name}` : o.hiringOrganization.name;
}

export default async function OpportunitiesPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const user = await requireUser();
  const sp = await searchParams;
  const display = sp.display === "table" ? "table" : "board";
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

  const where: Prisma.OpportunityWhereInput = { workspaceId: user.workspaceId, archivedAt: null };
  if (activeView) Object.assign(where, opportunityViewWhere(activeView.filterJson as Record<string, unknown>, user.id));
  if (deskValue === "me") where.ownerId = user.id;
  else if (deskValue) where.ownerId = deskValue;

  const fix = typeof sp.fix === "string" ? sp.fix : undefined;
  if (fix === "no-next-action") {
    where.stage = { in: OPEN_OPPORTUNITY_STAGES };
    where.primaryNextTaskId = null;
  }

  const opportunities = await prisma.opportunity.findMany({
    where,
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      name: true,
      stage: true,
      stageEnteredAt: true,
      potentialRoleTitle: true,
      estimatedFeeAmount: true,
      estimatedFeeCurrency: true,
      probabilityOverride: true,
      isProbabilityOverridden: true,
      wonMandateId: true,
      kind: true,
      hiringOrganization: { select: { name: true } },
      portfolioCompany: { select: { name: true } },
      owner: { select: { firstName: true, lastName: true } },
      primaryNextTask: { select: { title: true, dueDate: true } },
      mandates: { select: { id: true, status: true }, take: 1 },
      leadContactPerson: { select: { firstName: true, lastName: true, clientContactProfile: { select: { roleAtFirm: true } } } },
      roles: { select: { title: true }, orderBy: { position: "asc" } },
    },
  });

  // An opportunity already linked to a mandate is resolved — it belongs in the Closed tray with a
  // link to the live search, never back in the open pipeline, whatever its stage field reads.
  const openOpportunitiesRaw = opportunities.filter((o) => (OPEN_OPPORTUNITY_STAGES as string[]).includes(o.stage) && !o.wonMandateId);
  const closedOpportunitiesRaw = opportunities.filter((o) => (CLOSED_OPPORTUNITY_STAGES as string[]).includes(o.stage) || o.wonMandateId);

  const stageWeighted = new Map<string, number>();
  let totalApprox = false;
  for (const o of openOpportunitiesRaw) {
    const { amount, approx } = convertedTotal([{ amount: weightedOpportunityValue(o), currency: o.estimatedFeeCurrency }], displayCurrency, ratesToGbp);
    if (approx) totalApprox = true;
    stageWeighted.set(o.stage, (stageWeighted.get(o.stage) ?? 0) + amount);
  }
  const totalWeighted = [...stageWeighted.values()].reduce((a, b) => a + b, 0);

  const openOpportunities: BoardOpportunity[] = openOpportunitiesRaw.map((o) => ({
    id: o.id,
    name: opportunityDisplayTitle(o),
    stage: o.stage,
    // Round 11 Pack C (C1): the card's own top line is the company alone (the
    // portfolio company when there is one, same preference as everywhere else that
    // names "the company" over the fund commissioning the search), not o.name
    // (which, post Pack C, reads "Role at Company" for a role opportunity).
    organizationName: o.portfolioCompany?.name ?? o.hiringOrganization.name,
    kind: o.kind,
    potentialRoleTitle: o.potentialRoleTitle,
    roleTitles: o.roles.map((r) => r.title),
    estimatedFeeAmount: o.estimatedFeeAmount?.toString() ?? null,
    estimatedFeeCurrency: o.estimatedFeeCurrency,
    weightedValue: weightedOpportunityValue(o),
    contactName: o.leadContactPerson ? `${o.leadContactPerson.firstName} ${o.leadContactPerson.lastName}` : null,
    contactRole: o.leadContactPerson?.clientContactProfile?.roleAtFirm ? label(o.leadContactPerson.clientContactProfile.roleAtFirm) : null,
    ownerName: `${o.owner.firstName} ${o.owner.lastName}`,
  }));

  const closedOpportunities: ClosedOpportunity[] = closedOpportunitiesRaw.map((o) => ({
    id: o.id,
    name: opportunityDisplayTitle(o),
    organizationName: clientLabel(o),
    stage: o.stage,
    estimatedFeeAmount: o.estimatedFeeAmount?.toString() ?? null,
    estimatedFeeCurrency: o.estimatedFeeCurrency,
    mandateId: o.mandates[0]?.id ?? null,
    mandateStatus: o.mandates[0]?.status ?? null,
  }));

  const listRows: OpportunityListRow[] = opportunities.map((o) => ({
    id: o.id,
    name: opportunityDisplayTitle(o),
    organizationName: clientLabel(o),
    stage: o.stage,
    estimatedFeeAmount: o.estimatedFeeAmount?.toString() ?? null,
    estimatedFeeCurrency: o.estimatedFeeCurrency,
    weightedValue: weightedOpportunityValue(o),
    ownerName: `${o.owner.firstName} ${o.owner.lastName}`,
    daysAtStage: daysAtStage(o.stageEnteredAt),
    nextStepText: o.primaryNextTask?.title ?? null,
  }));

  return (
    <div className="flex flex-1 flex-col gap-6">
      <PageHeader
        title="Opportunities"
        description={
          <>
            {openOpportunitiesRaw.length} open · <span className="text-[var(--color-ink)]">{formatConvertedMoney(totalWeighted, totalApprox, displayCurrency)}</span>{" "}
            {convertedLabel("in likely fees", totalApprox, displayCurrency)}
          </>
        }
        user={user}
        hideDeskPicker
      />
      {fix === "no-next-action" ? <FixBanner label="Opportunities with no next action" clearHref="/opportunities" /> : null}
      <OpportunitiesView
        display={fix ? "table" : display}
        openOpportunities={openOpportunities}
        closedOpportunities={closedOpportunities}
        listRows={listRows}
        displayCurrency={displayCurrency}
        ratesToGbp={ratesToGbp}
        deskOptions={deskOptions}
        deskValue={deskValue}
      />
    </div>
  );
}
